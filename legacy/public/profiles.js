const listKey = 'whiz.learners';
const activeKey = 'whiz.activeLearner';
export function learners() {
  try { return JSON.parse(localStorage.getItem(listKey)) || []; }
  catch { return []; }
}
export function activeLearner() {
  try { return sessionStorage.getItem(activeKey) ?? localStorage.getItem(activeKey) ?? ''; }
  catch { return ''; }
}
export function selectLearner(id) {
  sessionStorage.setItem(activeKey, id);
  localStorage.setItem(activeKey, id);
}
export function addLearner(name) {
  const profiles = learners();
  const id = crypto.randomUUID();
  profiles.push({id, name});
  localStorage.setItem(listKey, JSON.stringify(profiles));
  selectLearner(id);
}
export function studyKey(scope, deck) {
  const parts = ['whiz-study', 3, scope, deck];
  const id = activeLearner();
  if (id) parts.push(id);
  return JSON.stringify(parts);
}
