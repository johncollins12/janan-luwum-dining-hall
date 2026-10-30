/** Maps database/API errors to messages safe to show staff. Never echoes raw internals. */
export function friendlyDbError(e: { code?: string; message?: string; hint?: string } | null | undefined): string {
  if (!e) return 'Something went wrong. Please try again.';
  switch (e.code) {
    case '42501':
      return 'You do not have permission to do that.';
    case '23505':
      return 'That conflicts with an existing item (for example, a draft is already open for this section).';
    case '23514':
      if (e.message?.includes('at_least_one_active_admin'))
        return 'That would leave no active Administrator, so it was refused.';
      return 'One of the values is not allowed. Check lengths and required fields.';
    case '23503':
      return 'That refers to something that no longer exists.';
    case '40001':
    case '40P01':
      return 'Someone else changed this at the same moment. Please try again.';
    case 'P0001':
    case 'P0002':
      // Messages raised by our own database functions are written for people.
      return e.message ? capitalise(e.message) + '.' : 'That action is not allowed right now.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
