// Read-only owner-runtime supervisor. No execution-policy change or publication.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const LOCALES = Object.freeze(['fr', 'en', 'es', 'it', 'fi', 'de']);
export const LOCAL_PORT = 4331;
const HOST = '127.0.0.1';
const BASE = 'http://' + HOST + ':' + LOCAL_PORT;
const fail = (condition, message) => { if (!condition) throw Error(message); };

export function parseLaunchArgs(argv = []) {
    let locale = 'fr', noOpen = false;
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--locale' || argv[i] === '-Locale') {
            locale = argv[++i];
            fail(LOCALES.includes(locale), 'Invalid locale (fr, en, es, it, fi, de).');
        } else if (argv[i] === '--no-open' || argv[i] === '-NoOpen') noOpen = true;
        else throw Error('Unsupported option: ' + argv[i] + '. Use --locale <language> or --no-open.');
    }
    return { locale, noOpen };
}
function assertFile(file, message = 'Missing: ' + file) {
    fail(fs.existsSync(file) && fs.statSync(file).isFile(), message);
}
const sha = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const parseJson = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));

// Preserve the selector/manifest/audit seals. Owner Python recheck below
// separately validates the actual registry. Never recapture a generation.
export function prepareSelection({ root = ROOT, localAppData = process.env.LOCALAPPDATA } = {}) {
    fail(typeof localAppData === 'string' && path.isAbsolute(localAppData), 'LOCALAPPDATA must be available.');
    const pointer = path.join(localAppData, 'Konstellation', 'current-native', 'SELECTED.json');
    const pythonExe = path.join(localAppData, 'Programs', 'Python', 'Launcher', 'py.exe');
    assertFile(pointer);
    assertFile(pythonExe);
    assertFile(path.join(root, 'dist', 'index.html'), 'Missing compiled dist/index.html. Build XKore first.');
    const selection = parseJson(fs.readFileSync(pointer));
    fail(selection?.format === 'konstellation.current-selection/1' && selection.publication_authorized === false,
        'Invalid selected generation');
    const manifestPath = selection.manifest;
    fail(typeof manifestPath === 'string' && path.isAbsolute(manifestPath), 'Invalid selected manifest path');
    assertFile(manifestPath, 'Missing manifest: ' + manifestPath);
    const manifestBytes = fs.readFileSync(manifestPath), sha256 = sha(manifestBytes);
    fail(sha256 === selection.sha256, 'Current manifest changed');
    const manifest = parseJson(manifestBytes);
    fail(manifest?.format === 'konstellation.current-native/1' && manifest.publication_authorized === false,
        'Private current manifest required');
    const auditPath = path.join(path.dirname(manifestPath), 'AUDIT.json');
    assertFile(auditPath, 'No completed 762-scope audit');
    const auditBytes = fs.readFileSync(auditPath);
    fail(sha(auditBytes) === selection.audit_sha256, 'Audit seal mismatch');
    const audit = parseJson(auditBytes);
    fail(audit?.scopes === 762 && audit.manifest_sha256 === sha256 && audit.publication_authorized === false,
        'Current audit scope mismatch');
    return { manifestPath, sha256, pythonExe };
}

// Preserve the FullOnly launcher's explicit historical-profile isolation and
// override owned values case-insensitively (Windows environment semantics).
export function buildChildEnv(base, { manifestPath, sha256 }) {
    const owned = {
        GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1',
        KONSTELLATION_CURRENT_CONFIG: manifestPath, KONSTELLATION_CURRENT_SHA: sha256,
        KONSTELLATION_C1_EXPLORER: 'false', KONSTELLATION_DEPLOYMENT_PROFILE: 'local',
        KONSTELLATION_LOCAL_PRINCIPAL: 'local-user', KONSTELLATION_ALLOWED_HOSTS: 'localhost,127.0.0.1,[::1]',
        KONSTELLATION_ANONYMOUS_READONLY: 'false', KONSTELLATION_PUBLIC_READONLY: 'false',
        KONSTELLATION_ROLES: 'public', HOST, PORT: String(LOCAL_PORT),
        // Need the owned child's actual bind event, even if the inherited
        // log level is silent or NODE_ENV is test.
        KONSTELLATION_LOG_LEVEL: 'info',
    };
    const exclude = new Set([...Object.keys(owned), 'KONSTELLATION_V11_CONFIG',
        'KONSTELLATION_CURRENT_LIGHT', 'KONSTELLATION_BACKEND_CONFIG',
        'KONSTELLATION_AUTH_TOKENS', 'KONSTELLATION_DEV_ORIGIN']);
    return { ...Object.fromEntries(Object.entries(base).filter(([k]) => !exclude.has(k.toUpperCase()))), ...owned };
}

export function validateCatalog(catalog, locale) {
    fail(catalog?.currentFederation === true && catalog.publication_authorized === false
        && Array.isArray(catalog.items) && catalog.items.length === 127
        && catalog.items.filter(item => item?.kind === 'graph').length === 77
        && catalog.items.filter(item => item?.kind === 'native').length === 50,
        'Full current catalog refused: ' + locale);
}
export function validateGraphBootstrap(graph, locale) {
    fail(graph?.currentFederation === true && graph.c1?.locale === locale && graph.kristal === 'governance',
        'Current graph routing refused: ' + locale);
}
export function validateNativeBootstrap(native, locale) {
    fail(native?.currentFederation === true && native.currentNative?.kind === 'native' && native.kristal === 'accounting',
        'Current native routing refused: ' + locale);
}
export function selectSmokeCores(bootstrap) {
    fail(bootstrap?.capabilities?.xkore === true && bootstrap.context && Array.isArray(bootstrap.entities),
        'XKore route unavailable');
    const ids = [...new Set(bootstrap.entities.map(entity => entity?.id)
        .filter(id => typeof id === 'string' && id.length > 0))];
    const entry = bootstrap.c1?.entrypoint?.id;
    const cores = (ids.includes(entry) ? [entry, ...ids.filter(id => id !== entry)] : ids).slice(0, 4);
    fail(cores.length === 4, 'XKore smoke requires four authorized cores');
    return cores;
}
const isCount = n => Number.isSafeInteger(n) && n >= 0;
export function validateProjection(projection) {
    const { cores, membership, edgePage, page, counts, edges } = projection ?? {};
    fail(projection?.schemaVersion === 'xkore/1' && Array.isArray(cores) && cores.length === 4
        && Array.isArray(membership) && membership.length === 15
        && membership.every(item => isCount(item?.count)) && isCount(counts?.all)
        && isCount(page?.total) && page.total === counts.all
        && membership.reduce((sum, item) => sum + item.count, 0) === counts.all
        && isCount(edgePage?.returned) && Array.isArray(edges) && edges.length === edgePage.returned,
        'XKore projection smoke failed');
}
export function validateProof(proof) {
    fail(isCount(proof?.page?.returned) && proof.page.returned <= 1
        && Array.isArray(proof.assertions) && proof.assertions.length === proof.page.returned,
        'XKore proof smoke failed');
}

// request(url, {headers?, method?, body?, timeoutMs}) resolves to parsed JSON.
// Tests inject synthetic responses, never the private Manager.
export async function verifyHttpSmoke({ base = BASE, locale = 'fr', request = requestJson, log = console.log }) {
    fail(LOCALES.includes(locale), 'Invalid locale');
    for (const current of LOCALES) {
        validateCatalog(await request(base + '/api/kristals?ui=' + current, { timeoutMs: 30000 }), current);
        const headers = { 'X-Konstellation-Kristal': 'governance:' + current };
        const graph = await request(base + '/api/bootstrap', { headers, timeoutMs: 120000 });
        validateGraphBootstrap(graph, current);
        validateNativeBootstrap(await request(base + '/api/bootstrap', {
            headers: { 'X-Konstellation-Kristal': 'accounting:' + current }, timeoutMs: 120000,
        }), current);
        if (current === locale) {
            const cores = selectSmokeCores(graph);
            validateProjection(await request(base + '/api/xkore/constellation', {
                method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
                body: { context: graph.context, cores, limit: 1, edgeLimit: 1 }, timeoutMs: 30000,
            }));
            validateProof(await request(base + '/api/xkore/entity', {
                method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
                body: { context: graph.context, id: cores[0], offset: 0, limit: 1 }, timeoutMs: 30000,
            }));
            log('XKORE HTTP ' + current + ' : four cores, membership and proof pages PASS');
        }
        log('FULL HTTP ' + current + ' : catalog 127, graph and native PASS');
    }
}
async function requestJson(url, { method = 'GET', headers, body, timeoutMs = 30000, signal } = {}) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const response = await fetch(url, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect: 'error',
    });
    fail(response.ok, 'HTTP ' + response.status + ' for ' + new URL(url).pathname);
    return response.json();
}

export async function assertPortFree() {
    await new Promise((resolve, reject) => {
        const check = createServer();
        check.once('error', error => reject(Error('Port ' + LOCAL_PORT + ' unavailable (' + error.code + '); stop its existing service manually.')));
        check.listen({ host: HOST, port: LOCAL_PORT, exclusive: true }, () => {
            check.close(error => error ? reject(error) : resolve());
        });
    });
}

function trackChild(child) {
    let result = null;
    const done = new Promise(resolve => {
        const finish = value => { if (!result) { result = value; resolve(value); } };
        child.once('error', error => finish({ error }));
        child.once('close', (code, signal) => finish({ code, signal }));
    });
    return { child, done, get result() { return result; } };
}
function ensureChild(tracker, message) {
    fail(!tracker.result && tracker.child.exitCode === null && tracker.child.signalCode === null, message);
}
async function stopChild(tracker) {
    if (!tracker || tracker.result) return;
    tracker.child.kill('SIGTERM');
    await Promise.race([tracker.done, delay(5000, undefined, { ref: false })]);
    if (!tracker.result) {
        tracker.child.kill('SIGKILL');
        await tracker.done;
    }
}
async function waitReady(tracker, isBound, signal) {
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
        signal.throwIfAborted();
        ensureChild(tracker, 'Server stopped before readiness');
        if (isBound()) {
            try {
                const health = await requestJson(BASE + '/api/health', { timeoutMs: 2000, signal });
                if (health?.status === 'ok') {
                    ensureChild(tracker, 'Server stopped before readiness');
                    return;
                }
            } catch (error) {
                if (signal.aborted) throw error;
            }
        }
        await delay(1000, undefined, { signal });
    }
    throw Error('Server unavailable: ' + BASE + '/api/health');
}
function openBrowser(url) {
    // Fixed loopback URL and allowlisted locale; no cmd.exe shell interpolation.
    const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe');
    const opener = spawn(executable, ['url.dll,FileProtocolHandler', url], {
        stdio: 'ignore', windowsHide: true, shell: false,
    });
    const warn = () => console.warn('Browser could not be opened automatically. Open ' + url);
    opener.on('error', warn);
    opener.once('exit', code => { if (code !== 0) warn(); });
    // Like Start-Process, the browser is independent of the reader supervisor.
    opener.unref();
}

export async function launch(argv = process.argv.slice(2)) {
    if (argv.includes('--help') || argv.includes('-h')) {
        console.log('Usage: Konstallation-XKore.cmd [--locale fr|en|es|it|fi|de] [--no-open]');
        console.log('Starts the verified private local reader on http://127.0.0.1:4331/.');
        return;
    }
    const { locale, noOpen } = parseLaunchArgs(argv);
    const [major, minor] = process.versions.node.split('.').map(Number);
    fail(major > 24 || (major === 24 && minor >= 15), 'XKore requires Node.js >= 24.15.0.');
    fail(process.platform === 'win32', 'The private XKore owner launcher is intended for Windows.');
    const prepared = prepareSelection(), env = buildChildEnv(process.env, prepared);
    let active = null, interrupted = false;
    const controller = new AbortController();
    const interrupt = () => {
        interrupted = true;
        controller.abort();
        // Never stop a process that was not started by this invocation.
        if (active && !active.result) active.child.kill('SIGTERM');
    };
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', interrupt);
    try {
        await assertPortFree();
        controller.signal.throwIfAborted();
        console.log('Rechecking the 45 local repositories (read only)...');
        const recheck = path.join(ROOT, 'scripts', 'current-native', 'recheck.py');
        assertFile(recheck);
        active = trackChild(spawn(prepared.pythonExe, ['-3', '-B', recheck, prepared.manifestPath, prepared.sha256], {
            cwd: ROOT, env, stdio: 'inherit', shell: false,
        }));
        const checked = await active.done;
        controller.signal.throwIfAborted();
        fail(!checked.error && checked.code === 0, 'Registry verification refused.');
        active = null;

        // Repeat close to spawn, then require our own child's bind event.
        await assertPortFree();
        controller.signal.throwIfAborted();
        active = trackChild(spawn(process.execPath, ['server/index.mjs'], {
            cwd: ROOT, env, stdio: ['inherit', 'pipe', 'inherit'], shell: false,
        }));
        let bound = false;
        const lines = createInterface({ input: active.child.stdout, crlfDelay: Infinity });
        lines.on('line', line => {
            console.log(line);
            try {
                const event = JSON.parse(line);
                if (event.event === 'server_started' && event.host === HOST
                    && event.port === LOCAL_PORT && event.profile === 'local') bound = true;
            } catch { /* ordinary stdout is not a readiness event */ }
        });
        await waitReady(active, () => bound, controller.signal);
        await verifyHttpSmoke({ base: BASE, locale, request: async (url, options) => {
            ensureChild(active, 'Server stopped during smoke check');
            const result = await requestJson(url, { ...options, signal: controller.signal });
            ensureChild(active, 'Server stopped during smoke check');
            return result;
        } });
        controller.signal.throwIfAborted();
        const url = BASE + '/?ui=' + locale + '&k=agriculture';
        console.log('FULL CURRENT (127): ' + url);
        console.log('Private loopback server. Ctrl+C stops only this service. No publication.');
        if (!noOpen) openBrowser(url);
        const result = await active.done;
        if (!interrupted) fail(!result.error && result.code === 0, 'Server stopped unexpectedly.');
    } catch (error) {
        if (!interrupted) throw error;
    } finally {
        await stopChild(active);
        process.removeListener('SIGINT', interrupt);
        process.removeListener('SIGTERM', interrupt);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    launch().catch(error => {
        console.error('XKore startup refused: ' + error.message);
        process.exitCode = 1;
    });
}
