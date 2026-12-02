// Multi-tenant — PR6b : champs de l'écran « Configuration du site » (MULTI_TENANT.md §6.1).
//
// Rendus À PARTIR des specs de `src/lib/clubConfigWrite.ts` : le libellé affiché ici et la
// validation qui refuse la valeur viennent de la même ligne de la même table.
//
// Rien à voir avec `ConfigurationForm.tsx` / `ConfigDropdown.tsx`, qui sont les réglages d'un
// TOURNOI TMC (`GlobalConfig`, `TENNIS_RANKINGS`).
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { FieldSpec } from '../../lib/clubConfigWrite';
import FileDrop from '../FileDrop';

const INPUT_CLASS =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive';

function FieldLabel({ spec, htmlFor }: { spec: FieldSpec; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-foreground">
      {spec.label}
      {/* Le ⬤ : au niveau du groupe, ce qu'exige l'ouverture du site à Google (`GroupFields`) ;
          dans une entrée de liste, un champ sans lequel l'entrée ne s'enregistre pas. */}
      {spec.required && (
        <>
          <span aria-hidden className="ml-1 text-primary-ink">⬤</span>
          <span className="sr-only"> ({spec.requiredHint ?? 'obligatoire'})</span>
        </>
      )}
      {/* PR7 — les proportions sont une CONTRAINTE (le sélecteur refuse ce qui s'en écarte),
          la taille un MINIMUM : le libellé dit les deux plutôt qu'une définition exacte. */}
      {spec.dimensions && (
        <span className="ml-2 text-xs font-normal text-muted-foreground">
          à partir de {spec.dimensions.width} × {spec.dimensions.height} px
        </span>
      )}
    </label>
  );
}

function FieldHelp({ help }: { help?: string }) {
  if (!help) return null;
  return <p className="mt-1.5 text-xs text-muted-foreground">{help}</p>;
}

/**
 * Erreur AU CHAMP (brief admin du site, §2) : message textuel sous le champ, relié par
 * `aria-describedby`, en plus de `aria-invalid` et du bord rouge — jamais la couleur seule
 * (WCAG 3.3.1, 1.4.1). Pas de région live : la barre d'enregistrement annonce le résumé.
 */
export function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return <p id={id} className="mt-1.5 text-xs font-medium text-destructive">{error}</p>;
}

/** Attributs d'un contrôle en erreur, ou rien. */
function invalidProps(errorId: string, error?: string) {
  return error ? { 'aria-invalid': true, 'aria-describedby': errorId } : {};
}

export function ScalarField({
  spec,
  value,
  onChange,
  error,
  ariaLabel,
  rows = 4,
}: {
  spec: FieldSpec;
  value: string;
  onChange: (value: string) => void;
  /** Hauteur d'un texte long. */
  rows?: number;
  /** Message d'erreur de ce champ (`fieldErrors`), affiché dessous. */
  error?: string;
  /** Nom accessible plus précis que le libellé visible (« Libellé — chiffre clé n° 2 »). */
  ariaLabel?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const invalid = invalidProps(errorId, error);
  return (
    <div>
      <FieldLabel spec={spec} htmlFor={id} />
      {spec.type === 'longtext' ? (
        <textarea
          id={id}
          aria-label={ariaLabel}
          {...invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          placeholder={spec.placeholder}
          className={`${INPUT_CLASS} resize-y`}
        />
      ) : spec.type === 'color' ? (
        <div className="flex items-center gap-2">
          <input
            id={id}
            aria-label={ariaLabel}
            {...invalid}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={spec.placeholder}
            className={INPUT_CLASS}
          />
          {/* `input[type=color]` ne sait pas représenter le vide, qui est le défaut du contrat
              et une valeur parfaitement légitime : il assiste la saisie texte, il ne la
              remplace pas. */}
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`${spec.label} — sélecteur de couleur`}
            className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-input bg-background p-1"
          />
        </div>
      ) : (
        <input
          // PR6d — un MONTANT reste un `input[type=text]`. Un `input[type=number]` rend une
          // CHAÎNE VIDE dès que la saisie n'est pas un nombre : un « 15€ / h » collé
          // disparaîtrait, et une saisie invalide passerait pour un champ laissé vide, donc
          // pour une clé omise, au lieu du refus nommé d'`amountSchema`. `inputMode` suffit à
          // ouvrir le pavé numérique sur mobile.
          id={id}
          aria-label={ariaLabel}
          {...invalid}
          type={spec.type === 'email' ? 'email' : spec.type === 'tel' ? 'tel' : 'text'}
          inputMode={spec.type === 'number' ? 'decimal' : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={spec.placeholder}
          className={INPUT_CLASS}
        />
      )}
      <FieldError id={errorId} error={error} />
      <FieldHelp help={spec.help} />
    </div>
  );
}

/**
 * Case à cocher — les seuls booléens du contrat sont les drapeaux d'affichage de `settings.*`.
 *
 * Décocher écrit le booléen `false` et n'efface PAS la clé : c'est la seule façon de
 * distinguer « masqué explicitement » de « jamais configuré », l'absence de clé valant `true`
 * (web_site_brief §5.10). Pas de ⬤ ici — un drapeau a toujours une valeur, il n'est jamais
 * « vide ».
 */
export function BoolField({
  spec,
  value,
  onChange,
  error,
}: {
  spec: FieldSpec;
  value: boolean;
  onChange: (value: boolean) => void;
  error?: string;
}) {
  const errorId = `${useId()}-error`;
  return (
    <div>
      <label className="flex cursor-pointer items-center gap-2.5">
        <input
          {...invalidProps(errorId, error)}
          type="checkbox"
          checked={value}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-primary"
        />
        <span className="text-sm font-medium text-foreground">{spec.label}</span>
      </label>
      {/* Aligné sur le libellé plutôt que sur la case : la case n'est pas une puce de liste. */}
      <div className="pl-[1.625rem]">
        <FieldError id={errorId} error={error} />
        <FieldHelp help={spec.help} />
      </div>
    </div>
  );
}

/**
 * Ce qui compte est le RATIO, pas la taille exacte — et il se compare avec une TOLÉRANCE.
 *
 * Les deux gabarits d'affiche sont de l'A4 portrait, mais aucune définition en pixels ne tombe
 * juste : 794 × 1123 vaut 0,70703, 1414 × 2000 vaut 0,70700, 595 × 842 vaut 0,70665 — tous de
 * l'A4, aucun égal à l'autre. Un contrôle en produit en croix exact refusait donc un fichier
 * parfaitement utilisable au seul motif qu'il venait d'une autre définition du même format.
 *
 * 2 % de tolérance relative couvre toutes les définitions A4 courantes et refuse toujours ce
 * qui casse vraiment l'affiche : un 4:5 (0,80) est à 13 %, un 3:2 à 94 %. Un écart de 2 % au
 * pire déforme d'un demi-pourcent de hauteur, invisible.
 */
const RATIO_TOLERANCE = 0.02;

/** `0.70703` → `0,71` : c'est ce que lit l'admin, pas une valeur de calcul. */
function formatRatio(width: number, height: number): string {
  return (width / height).toFixed(2).replace('.', ',');
}

/**
 * Contrôle du GABARIT avant tout upload — PR7, les deux fonds d'affiche.
 *
 * REFUSER et non avertir : un avertissement se franchit d'un clic, et l'affiche fausse ne se
 * voit qu'après diffusion. Rend le message d'erreur, ou `null` si le fichier convient.
 *
 * Deux règles, et deux seulement :
 *   - les PROPORTIONS, à 2 % près — le fond des rencontres est rendu en `width/height: 100%`
 *     sans `object-fit`, une image aux mauvaises proportions y serait ÉTIRÉE en silence ;
 *   - une définition AU MOINS égale à celle du rendu — l'affiche est exportée à `pixelRatio: 2`,
 *     une image plus petite serait visiblement floue. Plus grande, elle est bienvenue.
 */
async function checkDimensions(
  file: File,
  expected: { width: number; height: number },
): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return 'Fichier image illisible — choisissez un PNG ou un JPEG.';
  const { width, height } = bitmap;
  bitmap.close();

  const target = expected.width / expected.height;
  if (Math.abs(width / height - target) / target > RATIO_TOLERANCE) {
    return `Proportions incompatibles : attendu un ratio de ${formatRatio(expected.width, expected.height)} (largeur ÷ hauteur), par exemple ${expected.width} × ${expected.height} px — reçu ${width} × ${height} px, soit ${formatRatio(width, height)}.`;
  }
  if (width < expected.width) {
    return `Image trop petite : l’affiche est rendue en ${expected.width} × ${expected.height} px, une image de ${width} × ${height} px y serait floue.`;
  }
  return null;
}

/**
 * Le POINT D'INTÉRÊT d'une image recadrée — PR9-ter.
 *
 * Le clic se mesure sur l'image ENTIÈRE, à proportions conservées. Un aperçu en
 * `cover` mesurerait les coordonnées dans le cadre rogné, puis déplacerait le sujet
 * au clic suivant. Le conteneur épouse ici l'image sans marge ni bande vide ; ses
 * pourcentages correspondent donc à ceux de l'image source, quel que soit son ratio.
 * La vitrine applique ensuite le point choisi à ses différents cadres en `cover`.
 *
 * La valeur est la CHAÎNE de l'état de formulaire, `'<x> <y>'`, et `''` vaut « pas de point
 * d'intérêt » — donc le centre, et donc AUCUNE clé écrite dans le JSONB. « Recentrer » remet
 * cette chaîne vide plutôt que `'50 50'` : recentrer, c'est revenir à l'état d'avant, pas
 * inscrire un centre explicite.
 *
 * Les pourcentages sont ARRONDIS à l'entier. Un point d'intérêt n'a pas besoin de mieux (1 %
 * d'une image de 400 px, c'est 4 px) et le JSONB reste lisible à l'œil.
 */
function FocalPointPicker({
  src,
  value,
  onChange,
}: {
  src: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [x, y] = value.trim() ? value.trim().split(/\s+/).map(Number) : [50, 50];
  const isSet = value.trim() !== '';

  const pick = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
    onChange(
      `${clamp(((event.clientX - rect.left) / rect.width) * 100)} ${clamp(
        ((event.clientY - rect.top) / rect.height) * 100,
      )}`,
    );
  };

  return (
    <div className="mt-2.5">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-foreground">
          Point d’intérêt{' '}
          <span className="font-normal text-muted-foreground">
            — cliquez sur ce qui doit rester visible quand l’image est recadrée.
          </span>
        </span>
        {/* Garder la place du bouton évite de déplacer l'image au premier clic. */}
        <button
          type="button"
          disabled={!isSet}
          onClick={() => onChange('')}
          className={`rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted ${isSet ? '' : 'invisible'}`}
        >
          Recentrer
        </button>
      </div>
      <div className="max-w-md">
        <div className="relative w-fit max-w-full">
          <img
            src={src}
            alt=""
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(false)}
            className="block h-auto max-h-80 w-auto max-w-full rounded-lg"
          />
          {loaded && (
            <div
              role="presentation"
              onClick={pick}
              title="Cliquez pour définir le point d’intérêt"
              className="absolute inset-0 cursor-crosshair rounded-lg"
            />
          )}
          {loaded && (
            <div
              aria-hidden
              className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{ left: `${x}%`, top: `${y}%`, backgroundColor: 'rgba(0,0,0,0.7)' }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * W3 (onboarding Ten'Up, brief SAAS_11 §13.4) : « Revenir au logo d'origine » / « Utiliser le logo
 * retouché ». Ne fait que changer la valeur du champ : le panneau l'enregistre comme une autre
 * saisie. Rien quand le club n'a pas d'original Ten'Up gardé, ou pendant qu'un fichier attend.
 */
export function LogoVariantSwitch({ value, original, clean, onChange }: {
  value: string; original?: string; clean?: string; onChange: (url: string) => void;
}) {
  if (!original) return null;
  const usingClean = Boolean(clean) && value === clean;
  const target = usingClean || !clean ? (value === original ? null : original) : clean;
  if (!target) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/20 p-3">
      <img src={target} alt="" className="h-12 w-12 rounded-md border border-border bg-white object-contain" />
      <p className="m-0 min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
        {target === original
          ? 'Logo retouché à l’inscription (fond retiré, recadré). L’original de Ten’Up est gardé.'
          : 'Le logo retouché à l’inscription est gardé : même dessin, fond retiré et recadré.'}
      </p>
      <button
        type="button"
        onClick={() => onChange(target)}
        className="rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
      >
        {target === original ? 'Revenir au logo d’origine' : 'Utiliser le logo retouché'}
      </button>
    </div>
  );
}

/**
 * Upload DIFFÉRÉ : le fichier choisi ici n'atteint le Storage qu'à l'enregistrement du
 * panneau. Uploader à la sélection laisserait un objet orphelin dans le bucket dès qu'on
 * change d'avis, et supprimerait l'ancienne image avant d'être sûr que l'écriture passe.
 *
 * PR9-ter — quand la spec porte `focal: true`, le sélecteur de point d'intérêt s'ouvre SOUS le
 * champ, sur l'aperçu de l'image en place ou du fichier en attente. Ce n'est volontairement pas
 * un item de plus dans la spec du groupe : le point d'intérêt n'existe que par son image, et se
 * règle donc là où on la voit.
 */
export function ImageField({
  spec,
  value,
  file,
  focal = '',
  onPick,
  onClear,
  onFocalChange,
  error,
  ariaLabel,
  collapseFocal = false,
  compact = false,
}: {
  spec: FieldSpec;
  /** Vignette réduite, pour une colonne étroite (entrée de liste d'un écran dédié). */
  compact?: boolean;
  /** Message d'erreur de ce champ (`fieldErrors`), affiché dessous. */
  error?: string;
  /** Nom accessible du sélecteur de fichier, à défaut le libellé du champ. */
  ariaLabel?: string;
  /** Brief admin du site, D8 : le point d'intérêt replié derrière « Recadrer cette image ». */
  collapseFocal?: boolean;
  /** URL enregistrée, ou '' si aucune. */
  value: string;
  /** Fichier choisi et pas encore envoyé. */
  file: File | null;
  /** Point d'intérêt de l'état de formulaire, `'<x> <y>'` — `''` = centré. */
  focal?: string;
  onPick: (file: File) => void;
  onClear: () => void;
  onFocalChange?: (value: string) => void;
}) {
  /** Refus de gabarit (PR7). Purement local : le fichier refusé n'atteint jamais l'état du
   *  panneau, donc encore moins le Storage. */
  const [formatError, setFormatError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);
  const [focalOpen, setFocalOpen] = useState(false);
  const id = useId();
  const errorId = `${id}-error`;

  const handlePick = async (picked: File) => {
    if (!picked.type.startsWith('image/')) {
      setFormatError('Choisissez un fichier image.');
      return;
    }
    const error = spec.dimensions ? await checkDimensions(picked, spec.dimensions) : null;
    setFormatError(error);
    if (!error) onPick(picked);
  };

  // Aperçu du fichier en attente. L'URL est révoquée dès qu'un autre fichier est choisi ou
  // que le champ est démonté — sans quoi chaque changement d'image fuit un blob.
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const shown = preview ?? (value || null);

  return (
    <div>
      <FieldLabel spec={spec} />
      <div
        className={`flex flex-wrap items-start gap-3 rounded-lg border-2 border-dashed p-3 transition-colors ${
          isDragging ? 'border-primary-ink bg-primary/10' : 'border-border bg-muted/20'
        }`}
        onDragEnter={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          dragDepth.current += 1;
          setIsDragging(true);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setIsDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dragDepth.current = 0;
          setIsDragging(false);
          const files = event.dataTransfer.files;
          if (files.length !== 1) {
            setFormatError('Déposez une seule image à la fois.');
            return;
          }
          void handlePick(files[0]);
        }}
      >
        {shown && (
          <img
            src={shown}
            alt=""
            className={`${compact ? 'h-14 w-14' : 'h-20 w-20'} rounded-lg border border-border bg-muted/40 object-contain`}
          />
        )}
        <div className={`flex min-w-0 ${compact ? 'basis-40' : 'basis-56'} flex-1 flex-col gap-2`}>
          <p className={isDragging ? 'text-sm text-muted-foreground' : 'sr-only'} aria-live="polite">
            {isDragging ? 'Déposez l’image ici' : ''}
          </p>
          {/* Le dépôt reste géré par la carte entière (ci-dessus), d'où `ownDropZone={false}`. */}
          <FileDrop
            accept="image/*"
            ariaLabel={ariaLabel ?? spec.label}
            describedBy={error ? errorId : undefined}
            ownDropZone={false}
            // « Retirer » d'un fichier en attente revient à l'image enregistrée ; sans fichier en
            // attente, il efface l'image enregistrée (même `onClear` qu'avant).
            fileName={file?.name ?? (value ? 'Image actuelle' : null)}
            onClear={onClear}
            onFiles={(files) => void handlePick(files[0])}
          />
          {formatError && (
            <p role="alert" className="text-xs font-medium text-destructive">{formatError}</p>
          )}
          {file && <p className="text-xs text-muted-foreground">Envoyée à l’enregistrement du panneau.</p>}
        </div>
      </div>
      <FieldError id={errorId} error={error} />
      {/* Aucune image : rien à cadrer, et un sélecteur sur du vide n'aurait rien à montrer. */}
      {spec.focal && onFocalChange && shown && collapseFocal && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>Cadrage : {focal.trim() ? 'point d’intérêt choisi' : 'centré'}</span>
          <span aria-hidden>·</span>
          <button
            type="button"
            aria-expanded={focalOpen}
            aria-controls={`${id}-focal`}
            onClick={() => setFocalOpen((open) => !open)}
            className="min-h-11 font-medium text-foreground underline underline-offset-2 sm:min-h-6"
          >
            {focalOpen ? 'Fermer le recadrage' : 'Recadrer cette image'}
          </button>
        </p>
      )}
      {spec.focal && onFocalChange && shown && (!collapseFocal || focalOpen) && (
        <div id={`${id}-focal`}>
          <FocalPointPicker key={shown} src={shown} value={focal} onChange={onFocalChange} />
        </div>
      )}
      <FieldHelp help={spec.help} />
    </div>
  );
}
