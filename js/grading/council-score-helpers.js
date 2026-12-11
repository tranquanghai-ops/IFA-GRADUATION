export function getCouncilMemberScorerId(member) {
  if (!member) return '';
  const email = String(member.memberEmail || member.email || '').toLowerCase().trim();
  return (member.type === 'guest' || member.isExternalGuest || (email && !email.endsWith('@tdtu.edu.vn')))
    ? email || member.memberId || ''
    : member.memberId || email || member.memberName || '';
}

export function getCouncilMemberSlots(council, activity) {
  const configured = Array.isArray(council?.memberSlots)
    ? council.memberSlots
    : (activity?.councilStructure?.slots || []);
  const slots = configured.map(slot => ({ ...slot }));
  const knownKeys = new Set(slots.map(slot => slot.key));
  for (const [key, member] of Object.entries(council?.membersBySlot || {})) {
    if (knownKeys.has(key) || !member) continue;
    const isGuest = member.type === 'guest' || member.isExternalGuest === true;
    slots.push({
      key,
      label: member.role || key,
      name: member.role || key,
      type: isGuest ? 'guest' : 'mandatory',
      canScore: member.canScore !== false
    });
    knownKeys.add(key);
  }
  return slots;
}
