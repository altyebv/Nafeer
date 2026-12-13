import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pageMetadata } from '@/lib/seo';
import PrivacyPolicyContent from '../PrivacyPolicyContent';

// ─── /privacy/nafeer ──────────────────────────────────────────────────────────
// Nafeer's own policy, for applicants and contributors. /privacy stays
// Basheer's (the student app links to it). Text: public/nafeer-privacy.txt.

export const metadata = {
  ...pageMetadata({
    title: 'سياسة الخصوصية — نفير',
    description: 'ما يجمعه نفير عن المتقدمين والمساهمين، ومن يراه، وإلى متى يُحتفظ به، وكيف تتحكم فيه.',
    path: '/privacy/nafeer',
    absoluteTitle: true,
  }),
  authors: [{ name: 'Altyeb Abdaljalil', url: 'https://altyeb.my/' }],
  creator: 'Altyeb Abdaljalil (@altyebv)',
};

export default async function NafeerPrivacyPage() {
  const policyPath = path.join(process.cwd(), 'public', 'nafeer-privacy.txt');
  const policy = await readFile(policyPath, 'utf8');
  const englishStart = policy.search(/^# Privacy Policy\s*$/m);
  if (englishStart < 0) throw new Error(`English policy section not found in ${policyPath}`);

  const arabic = policy.slice(0, englishStart).trim();
  const english = policy.slice(englishStart).trim();
  if (!arabic || !english) throw new Error(`Arabic or English policy section is empty in ${policyPath}`);

  return <PrivacyPolicyContent arabic={arabic} english={english} product={{ ar: 'نفير', en: 'Nafeer' }} />;
}
