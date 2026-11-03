import { getActiveCoefficients, listCoefficientVersions } from '@qima/db';
import { getDb } from '@/lib/db';
import { getLocale } from '@/lib/i18n';
import { CoefficientsEditor } from './CoefficientsEditor';

export const dynamic = 'force-dynamic';

export default async function AdminCoefficientsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { t } = getLocale((await params).locale);
  const db = getDb();
  const [active, versions] = await Promise.all([
    getActiveCoefficients(db),
    listCoefficientVersions(db),
  ]);
  return (
    <main className="container wide">
      <h1>{t.admin.title}</h1>
      <p className="muted">{t.admin.intro}</p>
      {active ? (
        <CoefficientsEditor
          t={t}
          activeVersion={active.version}
          rows={active.rows}
          versions={versions.map((v) => ({ version: v.version, active: v.active }))}
        />
      ) : (
        <p className="alert">{t.admin.none}</p>
      )}
    </main>
  );
}
