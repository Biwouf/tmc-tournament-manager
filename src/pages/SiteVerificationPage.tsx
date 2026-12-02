// Fin d'onboarding, commit 2 — « Votre site en 3 vérifications » (`/admin/site/verification`).
// Le site d'un club self-serve est en ligne dès l'inscription (noindex) : trois cartes à confirmer
// (Coordonnées, Accueil, Tarifs), puis « Ouvrir mon site à Google ». Aucun nouveau formulaire :
// « Modifier » mène aux écrans existants. Écritures : `saveClubConfigGroup` (un appel par carte,
// avec les valeurs Ten'Up de la carte), `onboarding.site_reviewed`, puis la RPC
// `club_set_site_published` au seul clic sur « Ouvrir ». La proposition Ten'Up n'est pas consommée
// ici : le reste se relit depuis `/admin/site`.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { siteGaps } from '../../shared/siteReadiness.mjs';
import { useClub } from '../contexts/ClubContext';
import { useClubConfig } from '../hooks/useClubConfig';
import { useSitePublication } from '../hooks/useSitePublication';
import PageHeader from '../components/layout/PageHeader';
import SiteGapLinks from '../components/siteConfig/SiteGapLinks';
import { useCopy } from '../components/firstSteps/useCopy';
import type { ClubConfig } from '../lib/clubConfig';
import { saveClubConfigGroup, type GroupValue, type ListEntry } from '../lib/clubConfigWrite';
import { deleteConfigImage } from '../lib/configImages';
import { SITE_REVIEW_CARDS, clubSiteHost, markSiteReviewed, type SiteReviewCard } from '../lib/firstSteps';
import { groupPath } from '../lib/siteScreens';
import { missingSiteExtras, type SiteExtra } from '../lib/siteExtras';
import { supabase } from '../lib/supabase';
import { loadTenupSite } from '../lib/tenupSiteClient';
import {
  applyReview, buildReview, offerSummary, reviewPart, type ReviewItem, type TenupSiteProposal,
} from '../lib/tenupSiteImport';

const button = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition';
const primary = `${button} bg-primary text-primary-foreground hover:brightness-95`;
const secondary = `${button} border border-border bg-card text-card-foreground hover:bg-muted`;
const link = 'font-medium text-primary underline-offset-2 hover:underline';

const CARDS: Record<SiteReviewCard, { title: string; edit: string; path: string }> = {
  contact: { title: 'Coordonnées', edit: 'Modifier', path: groupPath('contact') },
  home: { title: 'Accueil', edit: 'Changer la photo ou le titre', path: groupPath('home') },
  pricing: { title: 'Tarifs', edit: 'Modifier tous les tarifs', path: groupPath('pricing') },
};

/** Bloc replié « Pour aller plus loin » : panneaux et écrans existants, rien de nouveau. Les
 * extras que Ten'Up ne donne pas (`siteExtras`) n'apparaissent plus qu'ici (commit 3). */
const FURTHER: { label: string; path: string; extra?: SiteExtra['id'] }[] = [
  { label: 'Bureau et équipe', path: groupPath('club') },
  { label: 'Terrains', path: groupPath('infra') },
  { label: 'Réseaux', path: groupPath('social') },
  { label: 'Mot du président·e', path: groupPath('club'), extra: 'president_quote' },
  { label: 'Partenaires', path: groupPath('partners'), extra: 'partners' },
  { label: 'Chiffres clés', path: groupPath('home'), extra: 'stats' },
];

const MAX_FLAGGED = 4;
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const text = (v: unknown) => String(v ?? '').trim();
const euros = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} €`;

/** Ce que la carte affichera une fois « C'est bon » : la config + les lignes Ten'Up cochées de la carte. */
function preview(config: ClubConfig, items: ReviewItem[], card: SiteReviewCard): GroupValue | null {
  return applyReview(config, items).groups.find((g) => g.group.key === card)?.value ?? null;
}

function summary(card: SiteReviewCard, config: ClubConfig, value: GroupValue | null): ReactNode[] {
  if (card === 'contact') {
    const v = value ?? config.contact;
    const street = text(v.address_street);
    const city = [text(v.address_postal_code), text(v.address_city)].filter(Boolean).join(' ');
    return [[street, city].filter(Boolean).join(', '), text(v.phone), text(v.email)].filter(Boolean);
  }
  if (card === 'home') {
    const image = text(value ? value.hero_image : config.home.hero_image);
    const title = text(value ? value.hero_title : config.home.hero_title);
    return [
      image && <img key="image" src={image} alt="" className="h-16 w-28 rounded-lg border border-border bg-muted object-cover" />,
      title && <span key="title" className="font-medium">{title}</span>,
    ].filter(Boolean);
  }
  const v = value ?? (config.pricing as unknown as GroupValue);
  const lists = ['membership', 'lessons', 'other_fees'].map((k) => (v[k] as ListEntry[] | undefined) ?? []);
  const count = lists.reduce((n, l) => n + l.length, 0);
  if (!count) return [];
  const prices = [...lists[0], ...lists[1]].map((e) => Number(String(e.price ?? '').replace(',', '.'))).filter((p) => p > 0);
  const range = prices.length ? (Math.min(...prices) === Math.max(...prices) ? euros(prices[0]) : `de ${euros(Math.min(...prices))} à ${euros(Math.max(...prices))}`) : '';
  return [text(v.season) && `Saison ${text(v.season)}`, [plural(count, 'formule'), range].filter(Boolean).join(' · ')].filter(Boolean);
}

/** Question posée pour une ligne signalée (brief : « Ten'Up affiche 1 € pour "Réduction". Est-ce le bon prix ? »). */
function question(item: ReviewItem): string {
  const name = item.entry ? text(item.list === 'other_fees' ? item.entry.label : item.entry.name) : '';
  if (item.warning === 'prix manquant') return `Ten’Up n’affiche pas de prix pour « ${name} ». Lequel afficher ?`;
  if (item.warning === 'prix à vérifier') return `Ten’Up affiche ${text(item.entry?.price) || '?'} € pour « ${name} ». Est-ce le bon prix ?`;
  if (item.warning?.startsWith('produit')) return `« ${name} » est un produit sur Ten’Up (balles, stage…). L’afficher ?`;
  if (item.current) return `${item.label} : remplacer « ${item.current} » par « ${item.next} » ?`;
  return `${item.label} : ${item.warning ?? ''}`;
}

export default function SiteVerificationPage() {
  const { clubId, club } = useClub();
  const { config, loading, reload } = useClubConfig();
  const { published, setSitePublished } = useSitePublication(club);
  const [proposal, setProposal] = useState<TenupSiteProposal | null>(null);
  const [proposalLoaded, setProposalLoaded] = useState(false);
  /** Corrections faites sur place (prix, case) : gardées d'un rechargement de la config à l'autre. */
  const [overrides, setOverrides] = useState<Record<string, Partial<ReviewItem>>>({});
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [saving, setSaving] = useState<SiteReviewCard | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SiteReviewCard, string>>>({});
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const pending = useRef(false);
  const doneTitle = useRef<HTMLHeadingElement>(null);
  const { state: copied, copy } = useCopy();

  useEffect(() => {
    if (!clubId) return;
    let cancelled = false;
    loadTenupSite(supabase, clubId).then(
      (r) => { if (!cancelled) { setProposal(r.proposal); setProposalLoaded(true); } },
      () => { if (!cancelled) setProposalLoaded(true); },
    );
    return () => { cancelled = true; };
  }, [clubId]);

  const clubName = club?.name;
  useEffect(() => {
    const previous = document.title;
    document.title = `Vérifier votre site · ${clubName ?? 'feelike.pro'} · feelike.pro`;
    return () => { document.title = previous; };
  }, [clubName]);

  useEffect(() => { if (opened) doneTitle.current?.focus(); }, [opened]);

  if (club && club.created_via !== 'self_serve') return <Navigate to="/admin/site" replace />;

  const ready = !loading && proposalLoaded && club && clubId;
  const items = (proposal ? buildReview(proposal, config) : []).map((item) => {
    const patch = overrides[item.id];
    if (!patch) return item;
    const next = { ...item, ...patch };
    if (patch.entry && item.list) next.next = offerSummary(item.list, patch.entry);
    return next;
  });
  const done = SITE_REVIEW_CARDS.filter((c) => reviewed.includes(c) || config.onboarding.site_reviewed.includes(c));
  const gaps = siteGaps(config);
  const left = SITE_REVIEW_CARDS.length - done.length;
  const canOpen = left === 0 && gaps.length === 0;
  const siteUrl = club ? `https://${clubSiteHost(club.slug)}` : '';

  const confirm = async (card: SiteReviewCard, cardItems: ReviewItem[]) => {
    if (saving || !clubId) return;
    setSaving(card);
    setErrors((e) => ({ ...e, [card]: undefined }));
    const write = applyReview(config, cardItems);
    for (const { group, value } of write.groups) {
      const result = await saveClubConfigGroup(clubId, group, value);
      if (!result.success) {
        setErrors((e) => ({ ...e, [card]: result.errors.join(' ') }));
        setSaving(null);
        reload();
        return;
      }
    }
    for (const image of write.replaced) await deleteConfigImage(image);
    const marked = await markSiteReviewed(clubId, card);
    if (marked.error) setErrors((e) => ({ ...e, [card]: marked.error }));
    else if (marked.state) setReviewed(marked.state.site_reviewed);
    setSaving(null);
    reload();
  };

  const open = async () => {
    if (!canOpen || pending.current) return;
    pending.current = true;
    setOpening(true);
    const problem = await setSitePublished(true);
    setOpenError(problem);
    setOpening(false);
    pending.current = false;
    if (!problem) setOpened(true);
  };

  const viewSite = (
    <a href={siteUrl} target="_blank" rel="noopener noreferrer" className={secondary}>
      Voir mon site<span className="sr-only"> (nouvel onglet)</span><span aria-hidden>&nbsp;↗</span>
    </a>
  );

  if (ready && (opened || published)) {
    return (
      <div className="min-h-screen">
        <PageHeader title="Vérifier votre site" breadcrumb={[{ label: 'Site vitrine', to: '/admin/site' }]} />
        <main className="container mx-auto max-w-2xl px-4 py-8">
          <section aria-labelledby="site-verif-done" className="rounded-2xl border bg-card/90 p-6 text-center shadow-sm">
            <h2 ref={doneTitle} tabIndex={-1} id="site-verif-done" className="m-0 text-xl font-semibold outline-none">Votre site est ouvert à Google</h2>
            <p className="m-0 mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{clubSiteHost(club.slug)}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {viewSite}
              <button type="button" className={secondary} onClick={() => void copy(siteUrl)}>Copier le lien</button>
              <Link to="/" className={primary}>Retour au tableau de bord</Link>
            </div>
            <p aria-live="polite" className="m-0 mt-2 min-h-5 text-sm text-muted-foreground">
              {copied === 'copied' ? 'Lien copié.' : copied === 'failed' ? `Copie impossible : ${siteUrl}` : ''}
            </p>
            <p className="m-0 mt-2 text-sm text-muted-foreground">Vous pourrez le refermer à tout moment, dans Site vitrine.</p>
          </section>
        </main>
      </div>
    );
  }

  const rest = items.filter((i) => reviewPart(i) === 'rest' && !i.follows);
  const extras = new Map(missingSiteExtras(config).map((e) => [e.id, e]));
  return (
    <div className="min-h-screen">
      <PageHeader
        title="Votre site est en ligne"
        breadcrumb={[{ label: 'Site vitrine', to: '/admin/site' }]}
        description={<p className="max-w-3xl">Vérifiez ces trois points : Google ne montrera votre site qu’après votre accord.</p>}
      />
      <main className="container mx-auto max-w-3xl px-4 pt-6">
        {!ready ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <div className="flex flex-col gap-4">
            <section aria-label="Adresse du site" className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card/90 p-4 shadow-sm">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-muted-foreground" />
              <p className="m-0 min-w-0 flex-1 basis-56 text-sm">
                <span className="font-semibold [overflow-wrap:anywhere]">{clubSiteHost(club.slug)}</span>
                <span className="text-muted-foreground"> · pas encore sur Google</span>
              </p>
              {viewSite}
            </section>

            <div>
              <p id="site-verif-progress" className="m-0 text-sm font-medium" aria-live="polite">{done.length} sur 3 vérifié{done.length > 1 ? 's' : ''}</p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-labelledby="site-verif-progress" aria-valuemin={0} aria-valuemax={3} aria-valuenow={done.length}>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done.length / 3) * 100}%` }} />
              </div>
            </div>

            {SITE_REVIEW_CARDS.map((card) => {
              const cardItems = items.filter((i) => reviewPart(i) === card);
              const isDone = done.includes(card);
              // Carte vérifiée : ce qui est enregistré, plus les propositions Ten'Up.
              const value = isDone ? null : preview(config, cardItems, card);
              const lines = summary(card, config, value);
              const fromTenup = !isDone && cardItems.some((i) => i.checked && !i.disabled);
              const flagged = cardItems.filter((i) => i.warning).slice(0, MAX_FLAGGED);
              const meta = CARDS[card];
              const setItem = (id: string, patch: Partial<ReviewItem>) => setOverrides((o) => ({ ...o, [id]: { ...o[id], ...patch } }));
              return (
                <section key={card} aria-labelledby={`site-verif-${card}`} className="rounded-2xl border bg-card/90 p-5 shadow-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id={`site-verif-${card}`} className="m-0 text-base font-semibold">{meta.title}</h2>
                    {fromTenup && <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Repris de Ten’Up</span>}
                    {isDone && <span className="ml-auto text-sm font-medium text-emerald-700">✓ Vérifié</span>}
                  </div>
                  {lines.length ? (
                    <div className={`mt-2 flex text-sm ${card === 'home' ? 'flex-wrap items-center gap-3' : 'flex-col gap-0.5'}`}>
                      {lines.map((line, i) => (typeof line === 'string' ? <p key={i} className="m-0 [overflow-wrap:anywhere]">{line}</p> : line))}
                    </div>
                  ) : (
                    <p className="m-0 mt-2 text-sm text-muted-foreground">Rien pour l’instant.</p>
                  )}
                  {flagged.length > 0 && !isDone && (
                    <ul className="m-0 mt-3 flex list-none flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                      {flagged.map((item) => (
                        <FlaggedRow key={item.id} item={item} disabled={saving === card} onChange={(patch) => setItem(item.id, patch)} />
                      ))}
                    </ul>
                  )}
                  {errors[card] && <p role="alert" className="m-0 mt-2 text-sm text-destructive">{errors[card]}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {lines.length > 0 && !isDone && (
                      <button type="button" className={primary} aria-busy={saving === card} onClick={() => void confirm(card, cardItems)}>
                        {saving === card ? 'Enregistrement…' : 'C’est bon'}
                      </button>
                    )}
                    <Link to={meta.path} className={secondary}>{lines.length ? meta.edit : 'À remplir'}</Link>
                  </div>
                </section>
              );
            })}

            <details className="rounded-2xl border bg-card/90 p-5 shadow-sm">
              <summary className="cursor-pointer text-base font-semibold">Pour aller plus loin, quand vous voulez</summary>
              <ul className="m-0 mt-2 flex list-none flex-col p-0 text-sm">
                {FURTHER.map((f) => {
                  const extra = f.extra && extras.get(f.extra);
                  return (
                    <li key={f.label}>
                      <Link to={f.path} className={`inline-flex min-h-11 items-center ${link}`}>{f.label}</Link>
                      {extra && <span className="text-muted-foreground"> — {extra.detail}</span>}
                    </li>
                  );
                })}
                {rest.length > 0 && (
                  <li><Link to="/admin/site" className={`inline-flex min-h-11 items-center ${link}`}>Relire le reste de Ten’Up ({rest.length})</Link></li>
                )}
              </ul>
            </details>

            <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
              <div className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground" id="site-verif-open-help" aria-live="polite">
                {left > 0
                  ? <p className="m-0">Plus que {plural(left, 'vérification')}.</p>
                  : gaps.length > 0
                    ? <SiteGapLinks gaps={gaps} lead="Il manque encore" />
                    : <p className="m-0">Tout est vérifié.</p>}
                {openError && <p role="alert" className="m-0 text-destructive">{openError}</p>}
              </div>
              <Link to="/" className={`inline-flex min-h-11 items-center text-sm ${link}`}>Plus tard</Link>
              <button type="button" aria-disabled={!canOpen} aria-busy={opening} aria-describedby="site-verif-open-help"
                onClick={() => void open()}
                className={`${primary} ${canOpen ? '' : 'cursor-not-allowed opacity-50 hover:brightness-100'}`}>
                {opening ? 'Ouverture…' : 'Ouvrir mon site à Google'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function FlaggedRow({ item, disabled, onChange }: { item: ReviewItem; disabled: boolean; onChange: (patch: Partial<ReviewItem>) => void }) {
  const id = `site-verif-${item.id.replace(/\W/g, '-')}`;
  if (item.disabled) return <li className="text-sm">{item.label} : {item.warning}</li>;
  return (
    <li className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <p id={`${id}-q`} className="m-0 min-w-0 flex-[1_1_14rem] [overflow-wrap:anywhere]">{question(item)}</p>
      {item.editable === 'offer' && item.entry && item.list !== 'other_fees' && (
        <input aria-label={`Prix — ${text(item.entry.name)}`} inputMode="decimal" disabled={disabled} value={item.entry.price}
          onChange={(e) => onChange({ entry: { ...item.entry!, price: e.target.value }, checked: true })}
          className="min-h-11 w-28 rounded-lg border border-border bg-background px-3" />
      )}
      {item.editable === 'offer' && item.entry && item.list === 'other_fees' && (
        <input aria-label={`Prix — ${text(item.entry.label)}`} disabled={disabled} value={item.entry.price}
          onChange={(e) => onChange({ entry: { ...item.entry!, price: e.target.value }, checked: true })}
          className="min-h-11 w-28 rounded-lg border border-border bg-background px-3" />
      )}
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium">
        <input id={id} type="checkbox" className="h-5 w-5 accent-primary" checked={item.checked} disabled={disabled}
          aria-describedby={`${id}-q`} onChange={(e) => onChange({ checked: e.target.checked })} />
        {item.editable === 'offer' ? 'Afficher' : 'Remplacer'}
      </label>
    </li>
  );
}
