const { randomUUID } = require('node:crypto');

const fields = 'id, name, client, status, deadline::text AS deadline, next_action AS "nextAction", created_at AS "createdAt"';
function createStore(pool) {
  return {
    async getAll(userId) {
      const { rows } = await pool.query(
        'SELECT ' + fields + ' FROM projects WHERE user_id = $1 ORDER BY created_at DESC, id', [userId]);
      return rows;
    },
    async addProject(userId, { name, client, status = 'Not Started', nextAction = '', deadline = null }) {
      const { rows } = await pool.query(
        'INSERT INTO projects (id,user_id,name,client,status,next_action,deadline) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ' + fields,
        [randomUUID(), userId, name, client, status, nextAction, deadline]);
      return rows[0];
    },
    async updateProject(userId, id, updates) {
      // Column names are selected only from this fixed allowlist.
      const columns = { name: 'name', client: 'client', status: 'status', nextAction: 'next_action', deadline: 'deadline' };
      const entries = Object.entries(updates);
      const set = entries.map(([key], i) => columns[key] + ' = $' + (i + 3)).join(', ');
      const { rows } = await pool.query(
        'UPDATE projects SET ' + set + ' WHERE id = $1 AND user_id = $2 RETURNING ' + fields,
        [id, userId, ...entries.map(([, value]) => value)]);
      return rows[0];
    },
    async deleteProject(userId, id) {
      const { rowCount } = await pool.query('DELETE FROM projects WHERE id = $1 AND user_id = $2', [id, userId]);
      return rowCount === 1;
    }
  };
}
module.exports = { createStore };
