import { Check, Minus } from 'lucide-react';
import { PERMISSIONS, PERMISSION_LABELS, ROLE_DEFINITIONS, ROLES } from '@shared/roles';
import { Card } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';

/** Matriz de niveles y permisos (misma definición que aplica el backend). */
export function AccessLevelsMatrix() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ROLES.map((r) => (
          <Card key={r} className="p-4">
            <div className="flex items-center justify-between"><span className="font-medium">{ROLE_DEFINITIONS[r].label}</span><span className="font-mono text-xs text-muted">nivel {ROLE_DEFINITIONS[r].level}</span></div>
            <p className="mt-1 text-xs text-muted">{ROLE_DEFINITIONS[r].description}</p>
          </Card>
        ))}
      </div>
      <Card>
        <Table>
          <THead><tr><TH>Permiso</TH>{ROLES.map((r) => <TH key={r} className="text-center">{ROLE_DEFINITIONS[r].label}</TH>)}</tr></THead>
          <TBody>
            {PERMISSIONS.map((p) => (
              <TR key={p}>
                <TD>{PERMISSION_LABELS[p]}<div className="font-mono text-[10px] text-muted">{p}</div></TD>
                {ROLES.map((r) => (
                  <TD key={r} className="text-center">
                    {ROLE_DEFINITIONS[r].permissions.includes(p) ? <Check className="mx-auto size-4 text-ok" aria-label="Permitido" /> : <Minus className="mx-auto size-4 text-muted/50" aria-label="No permitido" />}
                  </TD>
                ))}
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
      <p className="text-xs text-muted">Regla de jerarquía: cada usuario solo puede crear o modificar usuarios de nivel inferior al suyo. Los permisos se comprueban en el servidor en cada consulta.</p>
    </div>
  );
}
