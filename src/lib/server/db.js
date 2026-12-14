import {PGlite} from '@electric-sql/pglite';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {hashPassword} from './security.js';
const root=resolve(process.env.ORCHAS_DATA_DIR||'./data');
export const init=async()=>{
 await mkdir(root,{recursive:true,mode:0o700});
 const keyPath=join(root,'vault.key');
 try{await writeFile(keyPath,randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}
 const key=await readFile(keyPath);
 const db=new PGlite(join(root,'postgres'));
 await db.waitReady;
 await db.exec(`
 CREATE TABLE IF NOT EXISTS users(id text PRIMARY KEY, username text UNIQUE NOT NULL, email text UNIQUE, password text NOT NULL, recovery text UNIQUE, must_change boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
 CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires timestamptz NOT NULL);
 CREATE TABLE IF NOT EXISTS agents(id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, name text NOT NULL, description text NOT NULL DEFAULT '', prompt text NOT NULL DEFAULT '', provider text NOT NULL DEFAULT '', model text NOT NULL DEFAULT '', secret text NOT NULL DEFAULT '', x integer NOT NULL DEFAULT 100, y integer NOT NULL DEFAULT 100, created_at timestamptz DEFAULT now(), UNIQUE(user_id,id));
 CREATE TABLE IF NOT EXISTS links(user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, source text NOT NULL, target text NOT NULL, PRIMARY KEY(user_id,source,target), FOREIGN KEY(user_id,source) REFERENCES agents(user_id,id) ON DELETE CASCADE, FOREIGN KEY(user_id,target) REFERENCES agents(user_id,id) ON DELETE CASCADE, CHECK(source<>target));
 CREATE TABLE IF NOT EXISTS workflows(id text PRIMARY KEY,user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,name text NOT NULL,steps jsonb NOT NULL DEFAULT '[]',created_at timestamptz DEFAULT now());
 ALTER TABLE workflows ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'sequential';
 CREATE TABLE IF NOT EXISTS messages(id text PRIMARY KEY,user_id text NOT NULL,agent_id text NOT NULL,role text NOT NULL,content text NOT NULL,created_at timestamptz DEFAULT now(),FOREIGN KEY(user_id,agent_id) REFERENCES agents(user_id,id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS runs(id text PRIMARY KEY,user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,workflow_id text REFERENCES workflows(id) ON DELETE SET NULL,status text NOT NULL,input text NOT NULL,output jsonb NOT NULL DEFAULT '[]',created_at timestamptz DEFAULT now());
 ALTER TABLE runs ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'sequential';
 CREATE TABLE IF NOT EXISTS audit(id text PRIMARY KEY,user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,action text NOT NULL,detail text NOT NULL DEFAULT '',created_at timestamptz DEFAULT now());
 `);
 const p=process.env.ORCHAS_ADMIN_PASSWORD||'admin';
 await db.query('INSERT INTO users(id,username,password,must_change) VALUES($1,$2,$3,$4) ON CONFLICT(username) DO NOTHING',[randomUUID(),'admin',hashPassword(p),p==='admin']);
 await db.query("UPDATE runs SET status='interrupted' WHERE status='running'");
 await db.query('DELETE FROM sessions WHERE expires<now()');
 return {db,key};
};
let instance;
export function database(){return instance??=init()}
