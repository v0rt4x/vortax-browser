<?php
// VORTAX account server. It keeps one locked parcel per account and cannot open it: the key is made
// from the password on the person's own PC and never comes here. Needs PHP 8 with pdo_sqlite.
declare(strict_types=1);
const MAX_BOX = 6_000_000;
header('Content-Type: application/json'); header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff'); header('X-Robots-Tag: noindex');
function out(array $a, int $code = 200): never { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_SLASHES); exit; }
function fail(string $why, int $code = 400): never { out(['error' => $why], $code); }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(['vortax' => 'account server']);
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_BOX + 20000) fail('big', 413);
$in = json_decode((string)file_get_contents('php://input'), true); if (!is_array($in)) fail('bad');

$dir = getenv('VORTAX_DATA') ?: dirname(__DIR__) . '/vortax-data'; // beside the public folder, never inside it
if (!is_dir($dir) && !mkdir($dir, 0700, true)) fail('server', 500);
$db = new PDO("sqlite:$dir/accounts.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 8]);
$db->exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, code TEXT NOT NULL, wraps TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, box TEXT NOT NULL DEFAULT \'\', at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, pc TEXT NOT NULL, seen INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS tries(who TEXT NOT NULL, at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS tries_who ON tries(who, at);');
function q(string $sql, array $a = []): PDOStatement { global $db; $s = $db->prepare($sql); $s->execute($a); return $s; }
function text(string $k, int $min, int $max): string { global $in; $v = $in[$k] ?? null; if (!is_string($v) || strlen($v) < $min || strlen($v) > $max) fail('bad'); return $v; }
function secret(string $k): string { $v = text($k, 43, 44); if (!preg_match('/^[\w-]+=?$/', $v)) fail('bad'); return $v; }
function wraps(): string { global $in; $w = json_encode($in['wraps'] ?? null); if (!is_array($in['wraps'] ?? null) || strlen($w) > 2000) fail('bad'); return $w; }
// Counts in the last $sec seconds, and stops at $max. Addresses are kept only as a fingerprint, for a day at most.
function count_tries(string $who, int $max, int $sec): void { if ((int)q('SELECT count(*) n FROM tries WHERE who=? AND at>?', [$who, time() - $sec])->fetch()['n'] >= $max) fail('slow', 429); }
function add_try(string $who): void { q('INSERT INTO tries VALUES(?,?)', [$who, time()]); }
function lock(string $s): string { return password_hash($s, PASSWORD_BCRYPT, ['cost' => 10]); } // the secrets are full 32-byte keys already
function token(int $user): string { $t = bin2hex(random_bytes(32)); q('INSERT INTO tokens VALUES(?,?,?,?)', [hash('sha256', $t), $user, mb_substr(preg_replace('/[^\P{C}]+/u', '', (string)($GLOBALS['in']['pc'] ?? '')) ?? '', 0, 60), time()]); return $t; }
function me(): array { $h = hash('sha256', text('token', 64, 64)); $u = q('SELECT u.* FROM tokens t JOIN users u ON u.id=t.user WHERE t.hash=?', [$h])->fetch(); if (!$u) fail('signedout', 401); q('UPDATE tokens SET seen=? WHERE hash=?', [time(), $h]); return $u; }
if (random_int(1, 50) === 1) q('DELETE FROM tries WHERE at<?', [time() - 86400]);
$ip = hash('sha256', 'vortax' . date('Y-m-d') . ($_SERVER['REMOTE_ADDR'] ?? ''));
$name = isset($in['name']) ? mb_strtolower(trim(text('name', 3, 100))) : '';

// Checks a secret against its stored hash, with the same wait and the same answer for a name that does not exist.
function enter(string $field, string $given): array {
  global $name, $ip; count_tries("p$ip$name", 8, 900); count_tries("n$name", 60, 3600); count_tries("i$ip", 100, 3600);
  $u = q('SELECT * FROM users WHERE name=?', [$name])->fetch();
  if (!password_verify($given, $u ? $u[$field] : '$2y$10$abcdefghijklmnopqrstuuW6dWqfQ1mXKk0hYp8eYp7cS5b8fJr1K') || !$u) { add_try("p$ip$name"); add_try("n$name"); add_try("i$ip"); fail('wrong', 403); }
  return $u;
}

switch ($in['do'] ?? '') {
  case 'join':
    if (!preg_match('/^[\p{L}\p{N}._@+-]{3,100}$/u', $name)) fail('name');
    $auth = secret('auth'); $code = secret('code'); $w = wraps(); count_tries("j$ip", 20, 86400); add_try("j$ip");
    try { q('INSERT INTO users(name,pass,code,wraps,at) VALUES(?,?,?,?,?)', [$name, lock($auth), lock($code), $w, time()]); } catch (PDOException $e) { if (($e->errorInfo[1] ?? 0) === 19) fail('taken', 409); throw $e; }
    out(['token' => token((int)$db->lastInsertId())]);
  case 'login': $u = enter('pass', secret('auth')); out(['token' => token((int)$u['id']), 'wraps' => json_decode($u['wraps'])]);
  case 'code': $u = enter('code', secret('code')); out(['wraps' => json_decode($u['wraps'])]); // recovery, step 1: the parcel's key, still locked with the code
  case 'reset': // step 2, and also a normal change of password: signs every other PC out
    $u = isset($in['old']) ? enter('pass', secret('old')) : enter('code', secret('was')); $auth = secret('auth'); $code = secret('code'); $w = wraps();
    $db->beginTransaction(); q('UPDATE users SET pass=?, code=?, wraps=? WHERE id=?', [lock($auth), lock($code), $w, $u['id']]); q('DELETE FROM tokens WHERE user=?', [$u['id']]); $t = token((int)$u['id']); $db->commit(); out(['token' => $t]);
  case 'get': $u = me(); out(['rev' => (int)$u['rev'], 'box' => $u['box']]);
  case 'put': // only on top of the version this PC has seen
    $u = me(); $box = text('box', 1, MAX_BOX); $s = q('UPDATE users SET box=?, rev=rev+1 WHERE id=? AND rev=?', [$box, $u['id'], (int)($in['rev'] ?? -1)]); if (!$s->rowCount()) fail('newer', 409); out(['rev' => (int)$in['rev'] + 1]);
  case 'pcs': $u = me(); $h = hash('sha256', $in['token']); out(['pcs' => array_map(fn($t) => ['id' => substr($t['hash'], 0, 16), 'pc' => $t['pc'], 'seen' => $t['seen'], 'this' => $t['hash'] === $h], q('SELECT * FROM tokens WHERE user=? ORDER BY seen DESC', [$u['id']])->fetchAll())]);
  case 'drop': $u = me(); q('DELETE FROM tokens WHERE user=? AND substr(hash,1,16)=?', [$u['id'], text('id', 16, 16)]); out([]);
  case 'leave': q('DELETE FROM tokens WHERE hash=?', [hash('sha256', text('token', 64, 64))]); out([]);
  case 'delete': $u = enter('pass', secret('auth')); q('DELETE FROM users WHERE id=?', [$u['id']]); out([]);
}
fail('bad');
