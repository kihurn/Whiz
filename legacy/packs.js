import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const schema = JSON.parse(readFileSync(new URL('./public/pack.schema.json', import.meta.url)));
export const collections = ['topics', 'flashcards', 'questions'];
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
export function problem(status, message, errors = []) {
  return Object.assign(new Error(message), { status, errors });
}

// The versioned file is the source of structural constraints. References and
// stable-ID uniqueness are graph constraints and are checked after merging.
function inspect(rule, value, path, errors) {
  const fail = message => errors.push(path + ' ' + message);
  if (errors.length >= 80) return;
  if (rule.oneOf) {
    const variant = rule.oneOf.find(v => v.properties.type.const === value?.type);
    if (!variant) return fail('requires a supported question type.');
    return inspect(variant, value, path, errors);
  }
  if ('const' in rule && value !== rule.const) fail('must equal ' + rule.const + '.');
  if (rule.enum && !rule.enum.includes(value)) fail('must be one of ' + rule.enum.join(', ') + '.');
  if (rule.type === 'string' && (typeof value !== 'string' || !new RegExp(rule.pattern).test(value))) {
    fail(rule.pattern === identifier.source ? 'requires a valid ID.' : 'requires nonempty text.');
  }
  if (rule.type === 'array') {
    if (!Array.isArray(value)) return fail('must be an array.');
    if (value.length < rule.minItems) fail('needs at least ' + rule.minItems + ' entries.');
    value.forEach((item,i) => inspect(rule.items,item,path+'['+i+']',errors));
  }
  if (rule.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('must be an object.');
    for (const key of rule.required) if (!Object.hasOwn(value,key)) fail('is missing '+key+'.');
    for (const [key,item] of Object.entries(value)) {
      if (Object.hasOwn(rule.properties,key)) inspect(rule.properties[key],item,path+'.'+key,errors);
      else fail('contains unknown field '+key+'.');
    }
  }
}
function unique(items, path, errors) {
  const ids = new Set();
  for (const {id} of items) {
    if (ids.has(id)) errors.push(path+' contains duplicate ID '+id+'.');
    ids.add(id);
  }
  return ids;
}
export function mergeImport(existing, incoming, deletions = {}) {
  const errors = [];
  inspect(schema,incoming,'pack',errors);
  if (errors.length) throw problem(422,'Check the import fields.',errors);
  if (!deletions || typeof deletions !== 'object' || Array.isArray(deletions) ||
      Object.keys(deletions).some(k=>!collections.includes(k))) throw problem(422,'Invalid deletion list.');
  const pack = {...incoming};
  if (incoming.subject !== undefined) pack.subject = incoming.subject.trim();
  else if (existing?.subject !== undefined) pack.subject = existing.subject;
  const changes = {};
  for (const key of collections) {
    const before = new Map((existing?.[key] || []).map(item=>[item.id,item]));
    const incomingIds = unique(incoming[key],key,errors);
    const next = new Map(before);
    const group = changes[key] = {added:[],updated:[],deleted:[]};
    for (const item of incoming[key]) {
      if (!before.has(item.id)) group.added.push(item.id);
      else if (!isDeepStrictEqual(before.get(item.id),item)) group.updated.push(item.id);
      next.set(item.id,item);
    }
    const removed = deletions[key] ?? [];
    if (!Array.isArray(removed) || removed.some(id=>typeof id!=='string' || !identifier.test(id))) throw problem(422,'Invalid IDs in deletions.'+key+'.');
    for (const id of new Set(removed)) {
      if (incomingIds.has(id)) errors.push(key+'.'+id+' cannot be imported and removed together.');
      if (next.delete(id)) group.deleted.push(id);
    }
    pack[key] = [...next.values()];
  }
  const topics = new Set(pack.topics.map(t=>t.id));
  for (const item of [...pack.flashcards,...pack.questions]) {
    if (!topics.has(item.topicId)) errors.push(item.id+' references missing topic '+item.topicId+'.');
    if (item.options && !unique(item.options,item.id+'.options',errors).has(item.correctOptionId)) errors.push(item.id+' references missing correct option.');
    if (item.parts) unique(item.parts,item.id+'.parts',errors);
  }
  if (errors.length) throw problem(422,'Check pack IDs and references.',errors);
  return {pack,changes};
}
