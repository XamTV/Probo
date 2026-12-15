// Fabrique les archives des recettes du lot 3 (tests/cahier-de-recettes.md).
//
// Les archives que RG-07 doit refuser sont justement celles qu'un outil bien
// élevé refuse de fabriquer : un nom en ../, un lien symbolique. Le script
// réutilise donc l'écrivain de ZIP des tests de l'API, qui écrit l'archive
// octet par octet, plutôt que `zip`, qui nettoierait les noms dangereux.
//
// Usage : node scripts/archives-recette.ts [dossier]
// Par défaut, les archives sont écrites dans recette-archives/, ignoré par git.

import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { buildZip, type FixtureEntry, pdf } from '../apps/api/src/ingestion/zip-fixture-spec.ts';

const MO = 1024 * 1024;
const dossier = resolve(process.argv[2] ?? 'recette-archives');
mkdirSync(dossier, { recursive: true });

/** Un PDF de la taille voulue, incompressible : sa taille décompressée est sa taille réelle. */
function pdfDe(octets: number): Buffer {
  return Buffer.concat([pdf(), randomBytes(octets)]);
}

const archives: Record<string, { entrees: FixtureEntry[]; attendu: string }> = {
  'candidatures.zip': {
    attendu: '4 entrées retenues, aucune refusée',
    entrees: [
      { name: 'dupont_lea/cv.pdf', content: pdf('Léa Dupont, CV'), deflate: true },
      {
        name: 'dupont_lea/lettre_motivation.pdf',
        content: pdf('Léa Dupont, lettre'),
        deflate: true,
      },
      { name: 'martin_hugo/cv.pdf', content: pdf('Hugo Martin, CV'), deflate: true },
      { name: 'martin_hugo/releve_notes.pdf', content: pdf('Hugo Martin, notes'), deflate: true },
    ],
  },

  'refus.zip': {
    attendu: '1 entrée retenue, 5 refusées, dont 2 incidents de sécurité',
    entrees: [
      { name: 'dupont_lea/cv.pdf', content: pdf('Léa Dupont, CV'), deflate: true },
      // Au-dessus des 20 Mo par fichier : un accident, le lot continue.
      { name: 'dupont_lea/portfolio.pdf', content: pdfDe(25 * MO) },
      // Zip slip : le chemin final sortirait du dossier de destination.
      { name: '../../etc/cron.d/tache.pdf', content: pdf('charge utile') },
      // Lien symbolique vers un fichier du serveur, déguisé en PDF.
      { name: 'dupont_lea/diplome.pdf', content: Buffer.from('/etc/passwd'), unixMode: 0o120777 },
      // Un vrai fichier, mais pas un PDF.
      { name: 'dupont_lea/photo.jpg', content: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) },
      // Ce que le Finder de macOS ajoute à toute archive qu'il fabrique.
      { name: '__MACOSX/dupont_lea/._cv.pdf', content: Buffer.alloc(64) },
    ],
  },

  'bombe.zip': {
    attendu: 'lot arrêté : rapport de décompression au-dessus de 100',
    // Dix fichiers de 15 Mo de zéros, chacun sous le plafond par fichier : c'est
    // le rapport de l'archive entière, voisin de 1 000, qui doit l'arrêter.
    entrees: Array.from({ length: 10 }, (_, i) => ({
      name: `candidat_${i}/cv.pdf`,
      content: Buffer.concat([pdf(), Buffer.alloc(15 * MO)]),
      deflate: true,
    })),
  },

  'trop-de-fichiers.zip': {
    attendu: 'lot arrêté : plus de 4 000 fichiers',
    entrees: Array.from({ length: 4001 }, (_, i) => ({
      name: `candidat_${String(i).padStart(4, '0')}/cv.pdf`,
      content: pdf(`candidat ${i}`),
    })),
  },

  'trop-volumineux.zip': {
    attendu:
      'lot arrêté : taille décompressée au-dessus du plafond, abaissé à 10 Mo pour la recette',
    entrees: [1, 2, 3].map((n) => ({
      name: `candidat_${n}/portfolio.pdf`,
      content: pdfDe(5 * MO),
    })),
  },
};

for (const [nom, { entrees, attendu }] of Object.entries(archives)) {
  const archive = buildZip(entrees);
  writeFileSync(join(dossier, nom), archive);
  console.log(`${nom.padEnd(22)} ${(archive.length / MO).toFixed(1).padStart(6)} Mo   ${attendu}`);
}
console.log(`\nArchives écrites dans ${dossier}`);
