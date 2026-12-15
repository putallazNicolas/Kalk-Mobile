import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { PanelEmpty } from '../../components/panel/PanelEmpty';
import { PanelSection } from '../../components/panel/PanelSection';

/** Panel · Programas (design/S13): the list comes in the next PR; until then, the empty state. */
export default function ProgramasRoute() {
  const repos = useRepositories();
  const routines = useAsync(() => repos.routines.list(), [repos]);
  return (
    <PanelSection
      eyebrow="Tus programas"
      title="Programas"
      fallback="/rutinas"
      empty={
        routines.data?.length === 0 ? (
          <PanelEmpty
            icon="routines"
            title="Todavía no tenés programas"
            text="Armá el primero y asignáselo a un alumno. Los programas que armes acá aparecen también en tu app."
            actions={[]}
          />
        ) : undefined
      }
    />
  );
}
