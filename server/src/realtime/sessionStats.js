// Session analytics are derived from the persisted event log, and the end-of-session snapshot is
// computed by the same function, so dashboard numbers reconcile exactly with the log.
function computeSessionStats(events, { startedAt, endedAt } = {}) {
  const sorted = [...events].sort((a, b) => new Date(a.at) - new Date(b.at));
  let concurrent = 0; let peak = 0;
  let aiQuestions = 0; let triviaCards = 0; let chatMessages = 0;
  const participants = new Set();
  sorted.forEach((e) => {
    if (e.type === 'join') { concurrent += 1; peak = Math.max(peak, concurrent); if (e.userId) participants.add(String(e.userId)); }
    else if (e.type === 'leave') concurrent = Math.max(0, concurrent - 1);
    else if (e.type === 'ai_question') aiQuestions += 1;
    else if (e.type === 'trivia') triviaCards += 1;
    else if (e.type === 'chat') chatMessages += 1;
  });
  const start = startedAt || (sorted[0] && sorted[0].at);
  const end = endedAt || (sorted.length && sorted[sorted.length - 1].at);
  const durationSeconds = start && end ? Math.max(0, Math.round((new Date(end) - new Date(start)) / 1000)) : 0;
  return { durationSeconds, peakConcurrent: peak, uniqueParticipants: participants.size, aiQuestions, triviaCards, chatMessages };
}

module.exports = { computeSessionStats };
