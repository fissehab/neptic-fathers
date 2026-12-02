export function nextMidnightLocal(now = new Date()) {
return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}
