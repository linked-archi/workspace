import type { EditableSnapshot } from '../model/editor-session';
import { LocalModelSource } from '../sources/local-source';
import type { ModelSource } from '../sources/model-source';

const pageDrafts = new WeakMap<ModelSource, Map<string, EditableSnapshot>>();

export function draftStorageForSource(source: ModelSource): typeof draftStorage {
  const local = source instanceof LocalModelSource;
  const sourceId = source.sourceId;
  if (sourceId?.trim()) {
    const kind = local ? 'local' : 'custom';
    return (key, value) => draftStorage(JSON.stringify([kind, sourceId, key]), value);
  }
  // Keep the existing keys for ordinary local RDF files opened before source IDs were available.
  if (local) return draftStorage;

  // Anonymous host adapters can recover across a remount of the same object within this page.
  let drafts = pageDrafts.get(source);
  if (!drafts) {
    drafts = new Map();
    pageDrafts.set(source, drafts);
  }
  const sourceDrafts = drafts;
  return async (key, value) => {
    if (value === undefined) return structuredClone(sourceDrafts.get(key));
    if (value === null) sourceDrafts.delete(key);
    else sourceDrafts.set(key, structuredClone(value));
  };
}

/** Workspace-only, revision-keyed drafts. No token or user contact data is persisted here. */
export async function draftStorage(key:string, value?:EditableSnapshot|null):Promise<EditableSnapshot|undefined>{
  if(typeof indexedDB==='undefined')return undefined;
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('linked-archi-workspace-drafts',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',value===undefined?'readonly':'readwrite'),store=tx.objectStore('drafts');
    const r=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);
    let result:EditableSnapshot|undefined;r.onsuccess=()=>{result=r.result as EditableSnapshot|undefined;};tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}
