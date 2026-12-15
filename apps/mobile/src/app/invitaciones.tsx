import { PanelEmpty } from '../components/panel/PanelEmpty';
import { PanelSection } from '../components/panel/PanelSection';
import { useInvites } from '../lib/coach/useInvites';

/** Panel · Invitaciones (design/S13): the page comes in a later PR; until then, the empty state. */
export default function InvitacionesRoute() {
  const { invites } = useInvites();
  return (
    <PanelSection
      eyebrow="Tus alumnos"
      title="Invitaciones"
      fallback="/alumnos"
      empty={
        invites?.length === 0 ? (
          <PanelEmpty
            icon="link"
            title="No hay invitaciones"
            text="Generá un código o un link y mandáselo a tu alumno. Acá ves cuáles siguen vigentes."
            actions={[]}
          />
        ) : undefined
      }
    />
  );
}
