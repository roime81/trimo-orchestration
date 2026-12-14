import {randomBytes, scryptSync, timingSafeEqual, createHash, createCipheriv, createDecipheriv} from 'node:crypto';
export const token=()=>randomBytes(32).toString('hex');
export const digest=v=>createHash('sha256').update(v).digest('hex');
export function hashPassword(p){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex')}
export function verifyPassword(p,h){try{const [salt,stored]=h.split(':');return timingSafeEqual(Buffer.from(stored,'hex'),scryptSync(p,salt,64))}catch{return false}}
export function seal(value,key){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString('hex')).join(':')}
export function unseal(value,key){const [iv,tag,data]=value.split(':').map(x=>Buffer.from(x,'hex'));const d=createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8')}
export function planSteps(ids,agents){if(!Array.isArray(ids)||!ids.length||ids.length>20||new Set(ids).size!==ids.length||ids.some(id=>!agents.some(a=>a.id===id)))throw new Error('Select 1–20 distinct agents belonging to your account.');return ids}
