// Financial journals: never acknowledge a mutation or broadcast after an uncertain durable write.
import{openSync,writeFileSync,fsyncSync,closeSync,renameSync,mkdirSync,readFileSync}from'node:fs';import{dirname}from'node:path';
export function durableJson(file,value){if(!file)return;mkdirSync(dirname(file),{recursive:true});const temp=file+'.tmp';let fd;try{fd=openSync(temp,'w',0o600);writeFileSync(fd,JSON.stringify(value));fsyncSync(fd);}finally{if(fd!=null)closeSync(fd);}renameSync(temp,file);const d=openSync(dirname(file),'r');try{fsyncSync(d);}finally{closeSync(d);}}
export function readJournal(file){if(!file)return null;try{return JSON.parse(readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw Error('Financial journal unavailable/corrupt: '+e.message);}}
