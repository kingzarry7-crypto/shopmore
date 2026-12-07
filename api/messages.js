const { json, requireUser, supa } = require('./_supabase');

module.exports = async function messagesHandler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  const userId = encodeURIComponent(session.user.id);

  if (req.method === 'PATCH') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (body.all === true) {
        const response = await supa('/rest/v1/messages?user_id=eq.' + userId + '&read_at=is.null', {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ read_at: new Date().toISOString() })
        }, true);
        if (!response.ok) return json(res, 400, { error: 'Could not mark all messages read' });
        return json(res, 200, { ok: true, all: true });
      }
      const id = String(body.id || '').trim();
      if (!id) return json(res, 400, { error: 'Message id required' });
      const readAt = body.read === false ? null : new Date().toISOString();
      const response = await supa('/rest/v1/messages?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + userId, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ read_at: readAt })
      }, true);
      if (!response.ok) return json(res, 400, { error: 'Could not update message status' });
      return json(res, 200, { ok: true, read: readAt !== null });
    } catch (error) {
      return json(res, 400, { error: error.message || 'Message update failed' });
    }
  }

  if (req.method === 'DELETE') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const id = String(body.id || '').trim();
      if (!id) return json(res, 400, { error: 'Message id required' });
      const response = await supa('/rest/v1/messages?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + userId, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      }, true);
      if (!response.ok) return json(res, 400, { error: 'Could not delete message' });
      return json(res, 200, { ok: true, id });
    } catch (error) {
      return json(res, 400, { error: error.message || 'Message deletion failed' });
    }
  }

  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const response = await supa('/rest/v1/messages?user_id=eq.' + userId + '&select=id,title,body,category,read_at,created_at&order=created_at.desc&limit=30', {}, true);
    if (!response.ok) throw new Error('Could not load messages');
    return json(res, 200, { messages: await response.json() });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Could not load messages' });
  }
};
