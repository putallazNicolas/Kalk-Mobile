import { useEffect, useState } from 'react';

import { tokenStore } from '../account/tokenStore';

/** Email of the stored session ('' while it loads or when there is none): for the sidebar and the expired window. */
export function useSessionEmail(): string {
  const [email, setEmail] = useState('');
  useEffect(() => {
    let live = true;
    tokenStore
      .load()
      .then((session) => {
        if (live && session) setEmail(session.user.email);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return email;
}
