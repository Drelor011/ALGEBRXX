"""Проверка supabase/schema.sql на настоящем PostgreSQL (пакет pgserver).

Воспроизводит окружение Supabase, от которого зависит схема: auth.uid() (читает
идентификатор пользователя из настройки сессии), таблица auth.users с триггером
регистрации, схемы storage.* и публикация supabase_realtime. Затем дважды
выполняет schema.sql (второй запуск должен пройти без ошибок) и проверяет
политики и функции от имени разных пользователей."""
import json
import os
import shutil
import sys
import uuid

import psycopg2
import psycopg2.extensions
import pgserver

# psycopg2 не умеет передавать uuid.UUID сам — приводим к текстовому литералу.
psycopg2.extensions.register_adapter(uuid.UUID, lambda value: psycopg2.extensions.AsIs(f"'{value}'"))

ROOT = '/home/z/my-project'
SCHEMA = f'{ROOT}/algebrxx/supabase/schema.sql'
PGDATA = f'{ROOT}/.pgdata-rls'
REPORT = f'{ROOT}/scripts/rls-report.json'
ANON_SETTING = 'request.jwt.claim.sub'

# Минимум окружения Supabase, нужный схеме. auth.uid() в Supabase — обёртка над
# pg_catalog.uid(); она остаётся видимой и при пустом search_path функций.
STUBS = """
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}'::jsonb);
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid
);
alter table storage.objects enable row level security;
create function storage.foldername(fullpath text) returns text[] language sql immutable as $$
  select (string_to_array(fullpath, '/'))[1:array_length(string_to_array(fullpath, '/'), 1) - 1]
$$;
create function pg_catalog.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.uid() returns uuid language sql stable as $$ select pg_catalog.uid() $$;
create publication supabase_realtime;
grant usage on schema public, storage, auth to anon, authenticated;
grant all on all tables in schema storage to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
"""


class Checks:
    def __init__(self):
        self.items = []

    def ok(self, name, cond, detail=''):
        self.items.append({'check': name, 'ok': bool(cond), 'detail': str(detail)[:300]})
        print(f"[{'OK  ' if cond else 'FAIL'}] {name}" + ('' if cond else f' — {detail}'))

    def summary(self):
        failed = [i for i in self.items if not i['ok']]
        print(f'Итог: {len(self.items) - len(failed)} из {len(self.items)} проверок пройдено')
        json.dump({'total': len(self.items), 'failed': len(failed), 'items': self.items},
                  open(REPORT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        return len(failed)


def as_user(conn, uid, sql, params=None, role='authenticated'):
    """Выполняет запрос так, как его выполнял бы PostgREST от имени пользователя.

    Возвращает список строк для выборок и число затронутых строк для изменений."""
    with conn.cursor() as cur:
        cur.execute(f'set local role {role}')
        cur.execute("select set_config(%s, %s, true)", (ANON_SETTING, str(uid) if uid else ''))
        cur.execute(sql, params)
        result = cur.fetchall() if cur.description else cur.rowcount
        conn.commit()
        return result


def denied(conn, uid, sql, params=None, role='authenticated'):
    """Истинно, когда запрос отвергнут политикой (SQLSTATE 42501)."""
    try:
        as_user(conn, uid, sql, params, role=role)
    except psycopg2.Error as err:
        conn.rollback()
        return err.pgcode == '42501'
    return False


def raised(conn, uid, sql, params=None, role='authenticated'):
    """Истинно, когда функция сама отказала (raise exception, SQLSTATE P0001)."""
    try:
        as_user(conn, uid, sql, params, role=role)
    except psycopg2.Error as err:
        conn.rollback()
        return err.pgcode == 'P0001'
    return False


def add_user(conn, username, display):
    """Регистрация: строка в auth.users, профиль создаёт триггер."""
    uid = uuid.uuid4()
    with conn.cursor() as cur:
        cur.execute('insert into auth.users (id, raw_user_meta_data) values (%s, %s)',
                    (uid, json.dumps({'username': username, 'display_name': display})))
        cur.execute('select username, display_name from public.profiles where id = %s', (uid,))
        row = cur.fetchone()
        conn.commit()
    return uid, row


def main():
    if os.path.exists(PGDATA):
        shutil.rmtree(PGDATA)
    server = pgserver.get_server(PGDATA)
    conn = psycopg2.connect(server.get_uri())
    conn.autocommit = False
    checks = Checks()
    try:
        with conn.cursor() as cur:
            cur.execute(STUBS)
            conn.commit()
            sql = open(SCHEMA, encoding='utf-8').read()
            cur.execute(sql)
            conn.commit()
            checks.ok('Первый запуск schema.sql проходит без ошибок', True)
            cur.execute(sql)
            conn.commit()
            checks.ok('Повторный запуск schema.sql проходит без ошибок (данные сохраняются)', True)

        users = {}
        for key, name in (('a', 'carl'), ('b', 'sweet'), ('c', 'ryder'), ('d', 'smoke'), ('e', 'carl')):
            users[key] = add_user(conn, name, name.title())
            checks.ok(f'Триггер создаёт профиль при регистрации ({name})', users[key][1] is not None, users[key][1])
        with conn.cursor() as cur:
            cur.execute('select username from public.profiles where id = %s', (users['a'][0],))
            a_name = cur.fetchone()[0]
            cur.execute('select username from public.profiles where id = %s', (users['e'][0],))
            e_name = cur.fetchone()[0]
            cur.execute("select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages'")
            published = cur.fetchone() is not None
            conn.commit()
        checks.ok('Профиль получает имя из регистрации', a_name == 'carl', a_name)
        checks.ok('При занятом имени добавляется суффикс', e_name == 'carl_1', e_name)
        checks.ok('Таблица messages добавлена в публикацию realtime', published)

        a, b, c, d, e = (users[k][0] for k in 'abcde')

        # --- анонимный доступ ---
        with conn.cursor() as cur:
            cur.execute('set local role anon')
            cur.execute('select count(*) from public.profiles')
            anon_profiles = cur.fetchone()[0]
            conn.commit()
        checks.ok('Без входа профили не читаются', anon_profiles == 0, anon_profiles)
        checks.ok('Без входа нельзя вызвать start_dm',
                  denied(conn, None, 'select public.start_dm(%s)', (b,), role='anon') or raised(conn, None, 'select public.start_dm(%s)', (b,), role='anon'))
        checks.ok('Без входа нельзя отправить сообщение',
                  denied(conn, None, "insert into public.messages (conversation_id, sender_id, type, body) values (%s, %s, 'text', 'x')", (uuid.uuid4(), a), role='anon'))

        # --- профили ---
        checks.ok('Вошедший читает профили', as_user(conn, a, 'select count(*) from public.profiles')[0][0] == 5)
        checks.ok('Чужой профиль изменить нельзя', as_user(conn, a, 'update public.profiles set about = %s where id = %s', ('взлом', b)) == 0)
        checks.ok('Свой профиль изменяется', as_user(conn, a, 'update public.profiles set about = %s where id = %s', ('Grove Street. Home.', a)) == 1)
        checks.ok('Создать чужой профиль нельзя',
                  denied(conn, a, "insert into public.profiles (id, username, display_name) values (%s, 'ghost', '')", (b,)))

        # --- личный чат ---
        dm = as_user(conn, a, 'select public.start_dm(%s)', (b,))[0][0]
        again = as_user(conn, a, 'select public.start_dm(%s)', (b,))[0][0]
        checks.ok('Повторный start_dm возвращает тот же чат', dm == again)
        checks.ok('start_dm создаёт ровно двух участников',
                  as_user(conn, a, 'select count(*) from public.conversation_members where conversation_id = %s', (dm,))[0][0] == 2)
        checks.ok('Чат с самим собой не создаётся', raised(conn, a, 'select public.start_dm(%s)', (a,)))
        checks.ok('Чат с несуществующим пользователем не создаётся', raised(conn, a, 'select public.start_dm(%s)', (uuid.uuid4(),)))

        # --- сообщения ---
        msg = uuid.uuid4()
        sent = as_user(conn, a, "insert into public.messages (id, conversation_id, sender_id, type, body) values (%s, %s, %s, 'text', 'Привет')", (msg, dm, a))
        checks.ok('Участник отправляет сообщение от своего имени', sent == 1, sent)
        checks.ok('Отправить от чужого имени нельзя',
                  denied(conn, a, "insert into public.messages (conversation_id, sender_id, type, body) values (%s, %s, 'text', 'x')", (dm, b)))
        checks.ok('Посторонний не может написать в чужой чат',
                  denied(conn, c, "insert into public.messages (conversation_id, sender_id, type, body) values (%s, %s, 'text', 'x')", (dm, c)))
        checks.ok('Посторонний не видит сообщения чата', as_user(conn, c, 'select count(*) from public.messages where conversation_id = %s', (dm,))[0][0] == 0)
        checks.ok('Собеседник видит сообщение', as_user(conn, b, 'select body from public.messages where id = %s', (msg,))[0][0] == 'Привет')
        try:
            as_user(conn, a, "insert into public.messages (conversation_id, sender_id, type, body) values (%s, %s, 'text', '   ')", (dm, a))
            empty_ok = False
        except psycopg2.errors.CheckViolation:
            conn.rollback()
            empty_ok = True
        checks.ok('Пустое текстовое сообщение отклоняется', empty_ok)
        checks.ok('Помечает удалённым только автор', as_user(conn, b, 'update public.messages set deleted = true where id = %s', (msg,)) == 0)
        checks.ok('Автор помечает своё сообщение удалённым', as_user(conn, a, 'update public.messages set deleted = true, body = %s where id = %s', ('', msg)) == 1)
        live = uuid.uuid4()
        as_user(conn, a, "insert into public.messages (id, conversation_id, sender_id, type, body) values (%s, %s, %s, 'text', 'Второе')", (live, dm, a))

        # --- реакции ---
        reacted = as_user(conn, b, "insert into public.reactions (message_id, user_id, emoji) values (%s, %s, '❤️')", (live, b))
        checks.ok('Участник ставит реакцию', reacted == 1, reacted)
        checks.ok('Поставить реакцию от чужого имени нельзя',
                  denied(conn, b, "insert into public.reactions (message_id, user_id, emoji) values (%s, %s, '👍')", (live, a)))
        checks.ok('Посторонний не может поставить реакцию',
                  denied(conn, c, "insert into public.reactions (message_id, user_id, emoji) values (%s, %s, '👍')", (live, c)))
        checks.ok('Посторонний не видит реакции', as_user(conn, c, 'select count(*) from public.reactions where message_id = %s', (live,))[0][0] == 0)
        checks.ok('Участник видит реакции', as_user(conn, a, 'select count(*) from public.reactions where message_id = %s', (live,))[0][0] == 1)
        checks.ok('На удалённое сообщение реакцию не поставить',
                  denied(conn, b, "insert into public.reactions (message_id, user_id, emoji) values (%s, %s, '👍')", (msg, b)))
        as_user(conn, a, "insert into public.reactions (message_id, user_id, emoji) values (%s, %s, '👍')", (live, a))
        checks.ok('Чужую реакцию снять нельзя',
                  as_user(conn, b, 'delete from public.reactions where message_id = %s and user_id = %s and emoji = %s returning user_id', (live, a, '👍')) == [])
        checks.ok('Свою реакцию можно снять', len(as_user(conn, b, 'delete from public.reactions where message_id = %s and user_id = %s and emoji = %s returning user_id', (live, b, '❤️'))) == 1)

        # --- группы ---
        group = as_user(conn, a, 'select public.create_group(%s, %s::uuid[], null)', ('Grove Street Families', [b, c]))[0][0]
        checks.ok('Группа создаётся с автором и участниками', as_user(conn, a, 'select count(*) from public.conversation_members where conversation_id = %s', (group,))[0][0] == 3)
        checks.ok('Группа без названия не создаётся', raised(conn, a, 'select public.create_group(%s, %s::uuid[], null)', ('   ', [b])))
        added = as_user(conn, c, 'insert into public.conversation_members (conversation_id, user_id, added_by) values (%s, %s, %s)', (group, d, c))
        checks.ok('Участник добавляет нового участника от своего имени', added == 1, added)
        checks.ok('Добавивший записан в поле added_by',
                  str(as_user(conn, a, 'select added_by from public.conversation_members where conversation_id = %s and user_id = %s', (group, d))[0][0]) == str(c),
                  (as_user(conn, a, 'select added_by from public.conversation_members where conversation_id = %s and user_id = %s', (group, d)), c))
        checks.ok('Посторонний не может добавить участника',
                  denied(conn, e, 'insert into public.conversation_members (conversation_id, user_id, added_by) values (%s, %s, %s)', (group, e, e)))
        checks.ok('Добавить участника «от чужого имени» нельзя',
                  denied(conn, c, 'insert into public.conversation_members (conversation_id, user_id, added_by) values (%s, %s, %s)', (group, d, d)))
        checks.ok('Участник видит состав группы', as_user(conn, a, 'select count(*) from public.conversation_members where conversation_id = %s', (group,))[0][0] == 4)
        checks.ok('Посторонний не видит состав группы', as_user(conn, e, 'select count(*) from public.conversation_members where conversation_id = %s', (group,))[0][0] == 0)
        checks.ok('Участник выходит из группы сам', len(as_user(conn, b, 'delete from public.conversation_members where conversation_id = %s and user_id = %s returning user_id', (group, b))) == 1)
        checks.ok('Не создатель не может удалить создателя',
                  as_user(conn, c, 'delete from public.conversation_members where conversation_id = %s and user_id = %s returning user_id', (group, a)) == [])
        checks.ok('Создатель остаётся в группе', as_user(conn, a, 'select count(*) from public.conversation_members where conversation_id = %s and user_id = %s', (group, a))[0][0] == 1)
        checks.ok('Создатель удаляет участника', len(as_user(conn, a, 'delete from public.conversation_members where conversation_id = %s and user_id = %s returning user_id', (group, c))) == 1)
        checks.ok('Участник меняет название группы', as_user(conn, a, 'update public.conversations set title = %s where id = %s', ('Grove St. Families', group)) == 1)
        checks.ok('Бывший участник не меняет название', as_user(conn, c, 'update public.conversations set title = %s where id = %s', ('Захват', group)) == 0)
        checks.ok('Бывший участник не читает сведения о чате', as_user(conn, c, 'select count(*) from public.conversations where id = %s', (group,))[0][0] == 0)

        # --- отметка прочтения ---
        before = as_user(conn, a, 'select last_read_at from public.conversation_members where conversation_id = %s and user_id = %s', (dm, a))[0][0]
        as_user(conn, b, 'select public.mark_read(%s)', (dm,))
        after = as_user(conn, a, 'select last_read_at from public.conversation_members where conversation_id = %s and user_id = %s', (dm, a))[0][0]
        own = as_user(conn, b, 'select last_read_at > now() - interval \'2 minutes\' from public.conversation_members where conversation_id = %s and user_id = %s', (dm, b))[0][0]
        checks.ok('mark_read обновляет только собственную строку', before == after and own)

        # --- хранилище ---
        avatar = as_user(conn, a, "insert into storage.objects (bucket_id, name, owner) values ('avatars', %s, %s)", (f'{a}/avatar.jpg', a))
        checks.ok('Аватар загружается в свою папку', avatar == 1, avatar)
        checks.ok('Аватар в чужую папку не загружается',
                  denied(conn, a, "insert into storage.objects (bucket_id, name, owner) values ('avatars', %s, %s)", (f'{b}/avatar.jpg', a)))
        media = as_user(conn, a, "insert into storage.objects (bucket_id, name, owner) values ('media', %s, %s)", (f'{dm}/photo.jpg', a))
        checks.ok('Участник загружает вложение в папку своей беседы', media == 1, media)
        checks.ok('Посторонний не загружает вложение в чужую беседу',
                  denied(conn, e, "insert into storage.objects (bucket_id, name, owner) values ('media', %s, %s)", (f'{dm}/evil.jpg', e)))
        checks.ok('Вложение доступно только участникам беседы',
                  as_user(conn, e, "select count(*) from storage.objects where bucket_id = 'media' and name like %s", (f'{dm}/%',))[0][0] == 0
                  and as_user(conn, b, "select count(*) from storage.objects where bucket_id = 'media' and name like %s", (f'{dm}/%',))[0][0] == 1)
        checks.ok('Без входа хранилище не читается',
                  as_user(conn, None, "select count(*) from storage.objects", role='anon')[0][0] == 0)

        with conn.cursor() as cur:
            cur.execute('select count(*) from public.profiles')
            conn.commit()
            checks.ok('Данные после повторной установки схемы целы', cur.fetchone()[0] == 5)
        conn.rollback()
    finally:
        conn.close()
        server.cleanup()
        shutil.rmtree(PGDATA, ignore_errors=True)
    return checks.summary()


if __name__ == '__main__':
    sys.exit(1 if main() else 0)
