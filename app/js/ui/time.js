// Local civil-day helper (DESIGN §5.10): the next local midnight.
export function nextMidnightLocal(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}
