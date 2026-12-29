// Development test server. Never inherit a private Manager configuration or
// launch an external integration. Requires an already compiled local dist.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=fileURLToPath(new URL('../dist/index.html',import.meta.url));
if(!fs.existsSync(dist)) throw Error('Run npm run build before the isolated XKore browser test.');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|HOME|USERPROFILE|TEMP|TMP|TMPDIR|LANG|LC_ALL|NODE_ENV)$/i.test(key)));
Object.assign(env,{HOST:'127.0.0.1',PORT:'4333',KONSTELLATION_DEPLOYMENT_PROFILE:'local',
  KONSTELLATION_PACK:fileURLToPath(new URL('../data/demo.pack.json',import.meta.url)),
  KONSTELLATION_ROLES:'public'});
const child=spawn(process.execPath,['server/index.mjs'],{cwd:root,stdio:'inherit',env});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig));
child.once('error',error=>{console.error(error.message);process.exitCode=1;});
child.once('exit',code=>{process.exitCode=code??0;});
