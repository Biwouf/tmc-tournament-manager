// État d'édition d'UN groupe de config (extrait de `SiteConfigPanel`, brief admin du site PR0).
//
// Tout ce qui n'est pas du rendu : saisie, fichiers en attente, listes (ajout, retrait, ordre),
// validation et enregistrement. Le panneau à accordéon de `/admin/site` et les futurs écrans
// dédiés (Accueil, Tarifs, Partenaires) partagent ainsi la même mécanique d'enregistrement.
import { useEffect, useMemo, useRef, useState } from 'react';
import { deleteConfigImage, uploadConfigImage } from '../../lib/configImages';
import { createSitePreview } from '../../lib/sitePreview';
import {
  draftClubConfigGroup,
  focalKey,
  itemsOf,
  saveClubConfigGroup,
  validateClubConfigGroup,
  type FieldSpec,
  type GroupSpec,
  type GroupValue,
  type ListEntry,
  type ListSpec,
} from '../../lib/clubConfigWrite';

/** Chemin d'un champ image dans l'état du panneau : `logo` ou `infra_teaser.1.image`. */
export type PendingFiles = Record<string, File>;

export function entryPath(listKey: string, index: number, fieldKey: string) {
  return `${listKey}.${index}.${fieldKey}`;
}

/** Toutes les URL d'image portées par une valeur de groupe, listes comprises. */
function imageUrls(group: GroupSpec, value: GroupValue): string[] {
  const urls: string[] = [];
  for (const item of itemsOf(group)) {
    if (item.kind === 'list') {
      const entries = (value[item.key] as ListEntry[] | undefined) ?? [];
      for (const entry of entries) {
        for (const field of item.fields) {
          if (field.type === 'image' && entry[field.key]) urls.push(entry[field.key]);
        }
      }
    } else if (item.type === 'image' && typeof value[item.key] === 'string' && value[item.key]) {
      urls.push(value[item.key] as string);
    }
  }
  return urls;
}

function setAtPath(value: GroupValue, path: string, url: string): GroupValue {
  const [head, index, leaf] = path.split('.');
  if (leaf === undefined) return { ...value, [head]: url };
  const entries = ((value[head] as ListEntry[] | undefined) ?? []).map((entry, i) =>
    i === Number(index) ? { ...entry, [leaf]: url } : entry,
  );
  return { ...value, [head]: entries };
}

/**
 * Marqueur temporaire d'un champ image dont le fichier n'est pas encore envoyé. Il ne sort
 * jamais d'ici : chaque chemin marqué est réécrit par l'URL réelle juste après l'upload.
 * Le type `image` n'a volontairement AUCUN contrôle de format (cf. `FORMATS`), donc rien ne
 * s'oppose à cette valeur le temps de la validation.
 */
const PENDING_IMAGE = '(fichier en attente d’envoi)';

/**
 * Un fichier choisi vit dans `files` jusqu'à l'upload, PAS dans `value`. Valider `value` tel
 * quel refuse donc un champ image ⬤ qu'on vient pourtant de renseigner — le cas de
 * `partners[].logo`, premier champ image obligatoire à l'intérieur d'une entrée de liste (au
 * niveau du GROUPE, un ⬤ vide est accepté, d'où l'absence du problème sur `brand.logo`).
 *
 * On valide donc une PROJECTION où chaque chemin en attente porte une valeur non vide. L'ordre
 * de PR6b est préservé — valider, puis uploader : on n'envoie toujours rien au Storage pour un
 * panneau que l'écriture refusera.
 */
function withPendingImages(value: GroupValue, files: PendingFiles): GroupValue {
  return Object.keys(files).reduce((acc, path) => setAtPath(acc, path, PENDING_IMAGE), value);
}

/** Valeur d'un champ comparable entre la saisie (chaînes) et la sortie de la validation
 *  (montant en nombre, point d'intérêt en `{ x, y }`) : `210` et `'210'` sont la même valeur. */
function comparable(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object' && 'x' in v && 'y' in v) return `${(v as { x: number }).x} ${(v as { y: number }).y}`;
  return String(v);
}

const sameEntry = (a: ListEntry, b: ListEntry) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((field) => comparable(a[field]) === comparable(b[field]));

/** Entrées d'une liste sans ordre qui n'ont pas d'identique de l'autre côté : un simple
 *  déplacement (ajout en tête, retrait puis « Annuler ») n'est pas une modification. */
function unmatched(a: ListEntry[], b: ListEntry[]): [ListEntry[], ListEntry[]] {
  const rest = [...b];
  const left = a.filter((entry) => {
    const twin = rest.findIndex((other) => sameEntry(entry, other));
    if (twin === -1) return true;
    rest.splice(twin, 1);
    return false;
  });
  return [left, rest];
}

/**
 * Nombre de modifications non publiées : champs qui diffèrent de l'état publié (un par champ
 * d'entrée de liste ; une entrée ajoutée ou retirée compte pour une), plus les fichiers en attente.
 * Les listes de `unordered` sont comparées sans tenir compte de la position.
 * Exportée pour les tests.
 */
export function countChanges(
  value: GroupValue,
  persisted: GroupValue,
  files: PendingFiles,
  unordered: ReadonlySet<string> = new Set(),
): number {
  let count = Object.keys(files).length;
  for (const key of new Set([...Object.keys(value), ...Object.keys(persisted)])) {
    const now = value[key];
    const before = persisted[key];
    if (Array.isArray(now) || Array.isArray(before)) {
      let a = (Array.isArray(now) ? now : []) as ListEntry[];
      let b = (Array.isArray(before) ? before : []) as ListEntry[];
      if (unordered.has(key)) [a, b] = unmatched(a, b);
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (!a[i] || !b[i]) { count++; continue; }
        for (const field of new Set([...Object.keys(a[i]), ...Object.keys(b[i])])) {
          if (comparable(a[i][field]) !== comparable(b[i][field])) count++;
        }
      }
    } else if (comparable(now) !== comparable(before)) {
      count++;
    }
  }
  return count;
}

/** Issue d'une publication : refusée par la validation, échouée (envoi, écriture), réussie. */
export type SaveOutcome = 'invalid' | 'failed' | 'saved';

/** Issue d'un aperçu : refusé par la validation, échoué (envoi, dépôt), prêt avec son jeton. */
export type PreviewOutcome =
  | { status: 'invalid' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; token: string };

/** Entrée retirée d'une liste, avec ses fichiers en attente : `restoreEntry()` la remet. */
export type RemovedEntry = { index: number; entry: ListEntry; files: Record<string, File> };

/** Saisie mise de côté par `reset()`, que `restore()` remet (« Annuler » · « Rétablir »). */
export type EditorSnapshot = { value: GroupValue; files: PendingFiles };

export function useGroupEditor({
  group,
  initial,
  clubId,
  onSaved,
  brandLogos,
}: {
  group: GroupSpec;
  initial: GroupValue;
  clubId: string | null;
  onSaved: () => void;
  /** W3 : original Ten'Up et variantes du logo retouché (`brand`), gardés à l'enregistrement. */
  brandLogos?: { original?: string; variants?: Record<string, string> };
}) {
  const [value, setValue] = useState<GroupValue>(initial);
  /** Dernier état réellement en base — sert à savoir quelles images ont été remplacées. */
  const [persisted, setPersisted] = useState<GroupValue>(initial);
  const [files, setFiles] = useState<PendingFiles>({});
  /** Erreurs hors validation (club introuvable, envoi d'image, écriture refusée) : effacées à
   *  la saisie suivante. */
  const [otherErrors, setOtherErrors] = useState<string[]>([]);
  /** Vrai après un premier échec de validation : on revalide alors à chaque saisie, et seules
   *  les erreurs qui subsistent restent affichées (corriger un champ ne retire que la sienne). */
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  /** Images déjà envoyées pour un aperçu (PR4), sous `config/preview/` : la publication
   *  réutilise leur URL plutôt que de renvoyer le même fichier. */
  const uploaded = useRef(new WeakMap<File, string>());
  /** Valeur du dernier rendu : « Annuler » d'un toast appelle `restoreEntry` d'un rendu passé
   *  (celui du retrait), qui doit pourtant réinsérer dans la liste ACTUELLE. */
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });

  const live = useMemo(
    () => (checking ? validateClubConfigGroup(group, withPendingImages(value, files)) : null),
    [checking, group, value, files],
  );
  const fieldErrors = live && !live.valid ? live.fieldErrors : {};
  const errors = [...(live && !live.valid ? live.errors : []), ...otherErrors];

  const clearFeedback = () => {
    setOtherErrors([]);
    setSaved(false);
  };

  const edit = (updater: (prev: GroupValue) => GroupValue) => {
    clearFeedback();
    setValue(updater);
  };

  const entriesOf = (list: ListSpec) => (value[list.key] as ListEntry[] | undefined) ?? [];

  const setEntries = (list: ListSpec, next: ListEntry[]) =>
    edit((prev) => ({ ...prev, [list.key]: next }));

  /** Les fichiers en attente sont indexés par position : toute mutation de la liste doit les
   *  suivre, sinon un fichier choisi atterrit sur la mauvaise entrée. */
  const remapFiles = (listKey: string, moved: (index: number) => number | null) =>
    setFiles((prev) => {
      const next: PendingFiles = {};
      for (const [path, file] of Object.entries(prev)) {
        const [head, index, leaf] = path.split('.');
        if (head !== listKey || leaf === undefined) {
          next[path] = file;
          continue;
        }
        const target = moved(Number(index));
        if (target !== null) next[entryPath(listKey, target, leaf)] = file;
      }
      return next;
    });

  /** Ajoute une entrée vide en fin de liste, ou en tête avec `atStart` (partenaires, brief D4). */
  const addEntry = (list: ListSpec, { atStart = false }: { atStart?: boolean } = {}) => {
    const empty = Object.fromEntries(list.fields.map((f) => [f.key, ''])) as ListEntry;
    setEntries(list, atStart ? [empty, ...entriesOf(list)] : [...entriesOf(list), empty]);
    if (atStart) remapFiles(list.key, (i) => i + 1);
  };

  /** Retire une entrée ; renvoie de quoi la remettre à son rang (`restoreEntry`). */
  const removeEntry = (list: ListSpec, index: number): RemovedEntry => {
    const removed: RemovedEntry = { index, entry: entriesOf(list)[index], files: {} };
    for (const [path, file] of Object.entries(files)) {
      const [head, i, leaf] = path.split('.');
      if (head === list.key && Number(i) === index && leaf !== undefined) removed.files[leaf] = file;
    }
    setEntries(
      list,
      entriesOf(list).filter((_, i) => i !== index),
    );
    remapFiles(list.key, (i) => (i === index ? null : i > index ? i - 1 : i));
    return removed;
  };

  /** « Annuler » d'un retrait : l'entrée revient au même rang (ou en fin, si la liste a raccourci
   *  depuis), avec ses fichiers en attente. Renvoie le rang retrouvé. */
  const restoreEntry = (list: ListSpec, removed: RemovedEntry): number => {
    const entries = (latest.current[list.key] as ListEntry[] | undefined) ?? [];
    const index = Math.min(removed.index, entries.length);
    setEntries(list, [...entries.slice(0, index), removed.entry, ...entries.slice(index)]);
    remapFiles(list.key, (i) => (i >= index ? i + 1 : i));
    setFiles((prev) => {
      const next = { ...prev };
      for (const [leaf, file] of Object.entries(removed.files)) next[entryPath(list.key, index, leaf)] = file;
      return next;
    });
    return index;
  };

  const moveEntry = (list: ListSpec, index: number, delta: number) => {
    const entries = entriesOf(list);
    const target = index + delta;
    if (target < 0 || target >= entries.length) return;
    const next = [...entries];
    [next[index], next[target]] = [next[target], next[index]];
    setEntries(list, next);
    remapFiles(list.key, (i) => (i === index ? target : i === target ? index : i));
  };

  /**
   * PR9-ter — une NOUVELLE image repart du centre.
   *
   * Le point d'intérêt désigne un endroit de l'image PRÉCÉDENTE : le garder recadrerait la
   * nouvelle sur un point qui n'y veut plus rien dire, en silence. Contrepartie assumée :
   * choisir un fichier puis « Annuler » ne rend pas le point d'intérêt d'avant — le mémoriser
   * pour ce seul cas coûterait un état de plus, pour un clic à refaire.
   *
   * Le chemin de la clé sœur se déduit du chemin de l'image, ici comme ailleurs :
   * `hero_image` → `hero_image_focal`, `board.0.photo` → `board.0.photo_focal`. Le suffixe ne
   * contient pas de point, `setAtPath` le découpe donc exactement comme l'original.
   */
  const resetFocal = (spec: FieldSpec, path: string) => {
    if (!spec.focal) return;
    setValue((prev) => setAtPath(prev, focalKey(path), ''));
  };

  const pickFile = (spec: FieldSpec, path: string, file: File) => {
    clearFeedback();
    setFiles((prev) => ({ ...prev, [path]: file }));
    resetFocal(spec, path);
  };

  /** Annule un fichier en attente, ou retire l'image enregistrée si aucun n'est en attente. */
  const clearImage = (path: string) => {
    clearFeedback();
    if (files[path]) {
      setFiles((prev) => {
        const next = { ...prev };
        delete next[path];
        return next;
      });
      return;
    }
    setValue((prev) => setAtPath(prev, path, ''));
  };

  /** Revient à l'état publié et rend la saisie écartée, pour la remettre avec `restore()`. */
  const reset = (): EditorSnapshot => {
    const snapshot = { value, files };
    clearFeedback();
    setChecking(false);
    setValue(persisted);
    setFiles({});
    return snapshot;
  };

  const restore = (snapshot: EditorSnapshot) => {
    clearFeedback();
    setValue(snapshot.value);
    setFiles(snapshot.files);
  };

  const handleSave = async (): Promise<SaveOutcome> => {
    clearFeedback();
    if (!clubId) {
      setOtherErrors(['Club introuvable — enregistrement impossible.']);
      return 'failed';
    }

    // Valider AVANT d'uploader : inutile d'envoyer une image au Storage pour un panneau que
    // l'écriture va refuser — ce serait un orphelin garanti. Les fichiers en attente comptent
    // comme renseignés (`withPendingImages`), sans quoi un logo qu'on vient de choisir serait
    // refusé pour cause de champ vide.
    const validated = validateClubConfigGroup(group, withPendingImages(value, files));
    if (!validated.valid) {
      setChecking(true);
      return 'invalid';
    }

    setSaving(true);
    let next = validated.value;
    try {
      for (const [path, file] of Object.entries(files)) {
        next = setAtPath(next, path, uploaded.current.get(file) ?? (await uploadConfigImage(clubId, path, file)));
      }
    } catch (error) {
      setSaving(false);
      setOtherErrors([
        `Envoi de l’image impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      ]);
      return 'failed';
    }

    const result = await saveClubConfigGroup(clubId, group, next);
    if (!result.success) {
      setSaving(false);
      setOtherErrors(result.errors);
      return 'failed';
    }

    // Nettoyage APRÈS écriture réussie, et par URL plutôt que par champ : une entrée de liste
    // déplacée garde son image, seule celle qui n'est plus référencée nulle part est un
    // orphelin. Comparer champ par champ supprimerait l'image d'une entrée simplement
    // réordonnée.
    const kept = new Set(imageUrls(group, next));
    // W3 : l'original Ten'Up et les variantes restent restaurables, même quand `logo` change.
    if (brandLogos?.original) kept.add(brandLogos.original);
    for (const url of Object.values(brandLogos?.variants ?? {})) kept.add(url);
    for (const url of imageUrls(group, persisted)) {
      if (!kept.has(url)) await deleteConfigImage(url);
    }

    setValue(next);
    setPersisted(next);
    setFiles({});
    setChecking(false);
    setSaving(false);
    setSaved(true);
    onSaved();
    return 'saved';
  };

  /**
   * Aperçu (brief admin du site, PR4) : même validation que la publication, images en attente
   * envoyées sous `config/preview/`, puis brouillon déposé. Rien n'est écrit dans `club_settings`,
   * et ni `value` ni `files` ne changent : un échec laisse la saisie et la barre telles quelles.
   */
  const handlePreview = async (): Promise<PreviewOutcome> => {
    if (!clubId) return { status: 'failed', message: 'club introuvable' };
    const validated = validateClubConfigGroup(group, withPendingImages(value, files));
    if (!validated.valid) {
      setChecking(true);
      return { status: 'invalid' };
    }
    setPreviewing(true);
    try {
      let next = validated.value;
      for (const [path, file] of Object.entries(files)) {
        let url = uploaded.current.get(file);
        if (!url) {
          url = await uploadConfigImage(clubId, path, file, { preview: true });
          uploaded.current.set(file, url);
        }
        next = setAtPath(next, path, url);
      }
      const draft = await draftClubConfigGroup(clubId, group, next);
      if (!draft.success) return { status: 'failed', message: draft.errors.join(' ') };
      return { status: 'ready', token: await createSitePreview(clubId, draft.config) };
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : 'erreur inconnue' };
    } finally {
      setPreviewing(false);
    }
  };

  // Modifié = au moins une valeur qui diffère VRAIMENT de l'état publié : taper 999 dans un prix
  // puis remettre 150 n'est pas une modification (ni barre, ni « Quitter sans publier ? »).
  const unordered = useMemo(
    () => new Set(itemsOf(group).filter((item) => item.kind === 'list' && item.unordered).map((item) => item.key)),
    [group],
  );
  const changeCount = countChanges(value, persisted, files, unordered);
  const dirty = changeCount > 0;

  return {
    value,
    persisted,
    files,
    errors,
    fieldErrors,
    saved,
    saving,
    previewing,
    dirty,
    changeCount,
    edit,
    entriesOf,
    setEntries,
    addEntry,
    removeEntry,
    restoreEntry,
    moveEntry,
    pickFile,
    clearImage,
    handleSave,
    handlePreview,
    reset,
    restore,
  };
}
