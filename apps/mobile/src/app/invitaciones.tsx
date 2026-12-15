import { Redirect } from 'expo-router';

import { InvitesPage } from '../components/panel/InvitesPage';
import { usePanelMode } from '../lib/panel/mode';

/** Panel · Invitaciones: P2's list as a page. Outside the panel this route does not exist. */
export default function InvitacionesRoute() {
  return usePanelMode() === 'panel' ? <InvitesPage /> : <Redirect href="/alumnos" />;
}
