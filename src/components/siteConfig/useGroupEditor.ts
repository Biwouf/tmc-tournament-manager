// État d'édition d'UN groupe de config (extrait de `SiteConfigPanel`, brief admin du site PR0).
//
// Tout ce qui n'est pas du rendu : saisie, fichiers en attente, listes (ajout, retrait, ordre),
// validation et enregistrement. Le panneau à accordéon de `/admin/site` et les futurs écrans
// dédiés (Accueil, Tarifs, Partenaires) partagent ainsi la même mécanique d'enregistrement.
import { useState } from 'react';
import { deleteConfigImage, uploadConfigImage } from '../../lib/configImages';
import {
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
  const [errors, setErrors] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const clearFeedback = () => {
    setErrors([]);
    setFieldErrors({});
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

  const addEntry = (list: ListSpec) =>
    setEntries(list, [
      ...entriesOf(list),
      Object.fromEntries(list.fields.map((f) => [f.key, ''])) as ListEntry,
    ]);

  const removeEntry = (list: ListSpec, index: number) => {
    setEntries(
      list,
      entriesOf(list).filter((_, i) => i !== index),
    );
    remapFiles(list.key, (i) => (i === index ? null : i > index ? i - 1 : i));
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

  const handleSave = async () => {
    clearFeedback();
    if (!clubId) {
      setErrors(['Club introuvable — enregistrement impossible.']);
      return;
    }

    // Valider AVANT d'uploader : inutile d'envoyer une image au Storage pour un panneau que
    // l'écriture va refuser — ce serait un orphelin garanti. Les fichiers en attente comptent
    // comme renseignés (`withPendingImages`), sans quoi un logo qu'on vient de choisir serait
    // refusé pour cause de champ vide.
    const validated = validateClubConfigGroup(group, withPendingImages(value, files));
    if (!validated.valid) {
      setErrors(validated.errors);
      setFieldErrors(validated.fieldErrors);
      return;
    }

    setSaving(true);
    let next = validated.value;
    try {
      for (const [path, file] of Object.entries(files)) {
        next = setAtPath(next, path, await uploadConfigImage(clubId, path, file));
      }
    } catch (error) {
      setSaving(false);
      setErrors([
        `Envoi de l’image impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      ]);
      return;
    }

    const result = await saveClubConfigGroup(clubId, group, next);
    if (!result.success) {
      setSaving(false);
      setErrors(result.errors);
      return;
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
    setSaving(false);
    setSaved(true);
    onSaved();
  };

  // Toute édition remplace l'objet d'état : la comparaison de références suffit à repérer une
  // saisie non enregistrée.
  const dirty = value !== persisted || Object.keys(files).length > 0;

  return {
    value,
    persisted,
    files,
    errors,
    fieldErrors,
    saved,
    saving,
    dirty,
    edit,
    entriesOf,
    setEntries,
    addEntry,
    removeEntry,
    moveEntry,
    pickFile,
    clearImage,
    handleSave,
  };
}
