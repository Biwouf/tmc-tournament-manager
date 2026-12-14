-- Réparation : une base qui a reçu un brouillon de 2026101501_live_post_reactions (cas de DEV)
-- n'a pas `live_is_emoji` et limite les réactions aux 6 raccourcis d'origine : toute réaction
-- échoue alors (« function live_is_emoji(text) does not exist »). Cette migration remet la
-- version livrée. Idempotente : sans effet sur une base déjà conforme (PROD attendue).
BEGIN;

-- Un emoji unique (séquences ZWJ, tons de peau, drapeaux et keycaps compris), jamais du texte :
-- uniquement des points de code des blocs symboles/emoji, dont au moins un pictogramme.
CREATE OR REPLACE FUNCTION public.live_is_emoji(p text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(char_length(p) BETWEEN 1 AND 16
  AND p ~ '^[#*0-9©®︎️ -⯿〰〽㊗㊙\U0001F000-\U0001FAFF\U000E0020-\U000E007F]+$'
  AND p ~ '[©® -⯿〰〽㊗㊙\U0001F000-\U0001FAFF]',false)
$$;

ALTER TABLE public.live_post_reactions DROP CONSTRAINT IF EXISTS live_post_reactions_emoji_check,
 ADD CONSTRAINT live_post_reactions_emoji_check CHECK(live_is_emoji(emoji));

COMMIT;
