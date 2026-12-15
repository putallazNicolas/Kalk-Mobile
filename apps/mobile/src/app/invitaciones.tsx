import { PanelSection } from '../components/panel/PanelSection';

/** Panel · Invitaciones (design/S13): the page comes in a later PR. */
export default function InvitacionesRoute() {
  return <PanelSection eyebrow="Tus alumnos" title="Invitaciones" fallback="/alumnos" />;
}
