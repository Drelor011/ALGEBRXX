"""Отладочная утилита: проверяет варианты определения функции storage.foldername."""
import psycopg2
import pgserver

server = pgserver.get_server('/home/z/my-project/.pgdata-debug')
conn = psycopg2.connect(server.get_uri())
variants = [
    ("выражение со срезом", "select string_to_array('a/b/c', '/')[1:2]"),
    ("функция без среза", "create function public.probe1(fullpath text) returns text[] language sql immutable as $$ select string_to_array(fullpath, '/') $$"),
    ("функция со срезом в скобках", "create function public.probe2(fullpath text) returns text[] language sql immutable as $$ select (string_to_array(fullpath, '/'))[1:array_length(string_to_array(fullpath, '/'), 1) - 1] $$"),
    ("вызов", "select public.probe2('abc/def/x.jpg')"),
]
try:
    for name, sql in variants:
        try:
            with conn.cursor() as cur:
                cur.execute(sql)
                print(name, '->', cur.fetchall() if cur.description else 'ок')
                conn.commit()
        except psycopg2.Error as err:
            print(name, '-> ОШИБКА', err.pgcode, err.diag.message_primary)
            conn.rollback()
finally:
    conn.close()
    server.cleanup()
