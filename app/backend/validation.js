const STATUSES = ['Not Started', 'In Progress', 'Waiting on Client', 'Done'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validateProject(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Expected a JSON object');
  const result = {};
  for (const field of ['name', 'client', 'nextAction', 'status', 'deadline']) {
    if (!Object.hasOwn(body, field)) continue;
    const value = body[field];
    if (typeof value !== 'string') throw new Error(field + ' must be text');
    const trimmed = value.trim();
    if (field === 'deadline') {
      if (!trimmed) { result.deadline = null; continue; }
      const date = new Date(trimmed + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== trimmed || trimmed.startsWith('0000')) throw new Error('Invalid deadline');
    } else if (field === 'status') {
      if (!STATUSES.includes(trimmed)) throw new Error('Invalid status');
    } else if (trimmed.length > (field === 'nextAction' ? 2000 : 255) ||
      (field !== 'nextAction' && !trimmed)) {
      throw new Error('Invalid ' + field);
    }
    result[field] = trimmed;
  }
  if (!partial && (!result.name || !result.client)) throw new Error('name and client are required');
  if (partial && Object.keys(result).length === 0) throw new Error('No valid fields provided');
  return result;
}
module.exports = { STATUSES, UUID, validateProject };
