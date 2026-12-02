import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type AnnouncementIconKey =
  | 'telegram'
  | 'megaphone'
  | 'sparkles'
  | 'bell'
  | 'book'
  | 'award'
  | 'smartphone'
  | 'info';

export type DismissBehavior = 'until_refresh' | 'persistent';

export interface TelegramAnnouncementSettings {
  enabled: boolean;
  icon: AnnouncementIconKey;
  title: string;
  description: string;
  link_url: string;
  button_text: string;
  button_color: string;
  open_in_new_tab: boolean;
  dismissible: boolean;
  dismiss_behavior: DismissBehavior;
}

export const DEFAULT_TELEGRAM_SETTINGS: TelegramAnnouncementSettings = {
  enabled: false,
  icon: 'telegram',
  title: 'Join CCC Guru on Telegram',
  description: 'Free CCC Mock Tests, Study Notes & Exam Updates',
  link_url: '',
  button_text: 'Join Now',
  button_color: '#0088cc',
  open_in_new_tab: true,
  dismissible: true,
  dismiss_behavior: 'until_refresh',
};

export function isValidAnnouncementUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) {
    return /^\/[A-Za-z0-9/_?=&%-]*$/.test(trimmed) && !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidHexColor(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

export const SITE_SETTINGS_MIGRATION_SQL = `CREATE TABLE IF NOT EXISTS public.site_settings (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE OR REPLACE FUNCTION public.validate_site_settings()
RETURNS TRIGGER AS $$
DECLARE
  v_enabled BOOLEAN;
  v_title TEXT;
  v_description TEXT;
  v_button_text TEXT;
  v_url TEXT;
  v_color TEXT;
  v_icon TEXT;
BEGIN
  IF NEW.key IN ('global_announcement', 'telegram_announcement') THEN
    IF jsonb_typeof(NEW.value) <> 'object' THEN
      RAISE EXCEPTION 'announcement value must be a JSON object';
    END IF;
    IF jsonb_typeof(NEW.value->'enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'enabled must be a boolean';
    END IF;
    v_enabled := (NEW.value->>'enabled')::BOOLEAN;
    v_title := btrim(COALESCE(NEW.value->>'title', ''));
    v_description := btrim(COALESCE(NEW.value->>'description', ''));
    v_button_text := btrim(COALESCE(NEW.value->>'button_text', ''));
    v_url := btrim(COALESCE(NEW.value->>'link_url', NEW.value->>'telegram_url', ''));
    v_color := btrim(COALESCE(NEW.value->>'button_color', '#0088cc'));
    v_icon := btrim(COALESCE(NEW.value->>'icon', 'telegram'));
    IF char_length(v_title) = 0 OR char_length(v_title) > 120 THEN
      RAISE EXCEPTION 'title must be between 1 and 120 characters';
    END IF;
    IF char_length(v_description) = 0 OR char_length(v_description) > 240 THEN
      RAISE EXCEPTION 'description must be between 1 and 240 characters';
    END IF;
    IF char_length(v_button_text) = 0 OR char_length(v_button_text) > 40 THEN
      RAISE EXCEPTION 'button_text must be between 1 and 40 characters';
    END IF;
    IF v_color !~ '^#[0-9a-fA-F]{6}$' THEN
      RAISE EXCEPTION 'button_color must be a valid 6-digit hex color';
    END IF;
    IF v_icon NOT IN ('telegram', 'megaphone', 'sparkles', 'bell', 'book', 'award', 'smartphone', 'info') THEN
      RAISE EXCEPTION 'icon must be a supported icon identifier';
    END IF;
    IF v_enabled OR char_length(v_url) > 0 THEN
      IF v_url !~ '^(https://[A-Za-z0-9.-]+(/.*)?|/[A-Za-z0-9/_?=&%-]*)$' THEN
        RAISE EXCEPTION 'link_url must be a valid https:// URL or internal /path';
      END IF;
    END IF;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_site_settings ON public.site_settings;
CREATE TRIGGER trg_validate_site_settings
  BEFORE INSERT OR UPDATE ON public.site_settings
  FOR EACH ROW EXECUTE FUNCTION public.validate_site_settings();

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view site_settings" ON public.site_settings;
CREATE POLICY "Public can view site_settings" ON public.site_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins have full access to site_settings" ON public.site_settings;
CREATE POLICY "Admins have full access to site_settings" ON public.site_settings FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());`;

export const siteSettingsService = {
  async getTelegramAnnouncement(): Promise<{
    settings: TelegramAnnouncementSettings;
    updatedAt?: string;
    tableMissing?: boolean;
  }> {
    if (!isSupabaseConfigured || !supabase) {
      return { settings: DEFAULT_TELEGRAM_SETTINGS };
    }

    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value, updated_at')
      .in('key', ['global_announcement', 'telegram_announcement']);

    if (error) {
      const msg = `${error.code || ''} ${error.message || ''}`;
      if (msg.includes('PGRST205') || msg.includes('42P01') || msg.includes('site_settings')) {
        return { settings: DEFAULT_TELEGRAM_SETTINGS, tableMissing: true };
      }
      throw error;
    }

    if (!data || data.length === 0) {
      return { settings: DEFAULT_TELEGRAM_SETTINGS };
    }

    const preferred =
      data.find((r) => r.key === 'global_announcement') ??
      data.find((r) => r.key === 'telegram_announcement');

    if (!preferred?.value) {
      return { settings: DEFAULT_TELEGRAM_SETTINGS };
    }

    const raw = preferred.value as Partial<TelegramAnnouncementSettings> & {
      telegram_url?: string;
    };
    const resolvedUrl = (raw.link_url ?? raw.telegram_url ?? '').trim();

    return {
      settings: {
        enabled: raw.enabled === true,
        icon: raw.icon || 'telegram',
        title: raw.title?.trim() || DEFAULT_TELEGRAM_SETTINGS.title,
        description: raw.description?.trim() || DEFAULT_TELEGRAM_SETTINGS.description,
        link_url: resolvedUrl,
        button_text: raw.button_text?.trim() || DEFAULT_TELEGRAM_SETTINGS.button_text,
        button_color: isValidHexColor(raw.button_color || '')
          ? raw.button_color!.trim()
          : DEFAULT_TELEGRAM_SETTINGS.button_color,
        open_in_new_tab:
          typeof raw.open_in_new_tab === 'boolean'
            ? raw.open_in_new_tab
            : !resolvedUrl.startsWith('/'),
        dismissible: typeof raw.dismissible === 'boolean' ? raw.dismissible : true,
        dismiss_behavior:
          raw.dismiss_behavior === 'persistent' ? 'persistent' : 'until_refresh',
      },
      updatedAt: preferred.updated_at,
    };
  },

  async saveTelegramAnnouncement(
    input: TelegramAnnouncementSettings
  ): Promise<{ settings: TelegramAnnouncementSettings; updatedAt: string }> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured.');
    }

    const cleaned: TelegramAnnouncementSettings = {
      enabled: Boolean(input.enabled),
      icon: input.icon || 'telegram',
      title: input.title.trim(),
      description: input.description.trim(),
      link_url: input.link_url.trim(),
      button_text: input.button_text.trim(),
      button_color: isValidHexColor(input.button_color)
        ? input.button_color.trim()
        : DEFAULT_TELEGRAM_SETTINGS.button_color,
      open_in_new_tab: Boolean(input.open_in_new_tab),
      dismissible: input.dismissible !== false,
      dismiss_behavior:
        input.dismiss_behavior === 'persistent' ? 'persistent' : 'until_refresh',
    };

    if (!cleaned.title || cleaned.title.length > 120) {
      throw new Error('Announcement title must be between 1 and 120 characters.');
    }
    if (!cleaned.description || cleaned.description.length > 240) {
      throw new Error('Announcement description must be between 1 and 240 characters.');
    }
    if (!cleaned.button_text || cleaned.button_text.length > 40) {
      throw new Error('Button text must be between 1 and 40 characters.');
    }
    if (cleaned.enabled || cleaned.link_url.length > 0) {
      if (!isValidAnnouncementUrl(cleaned.link_url)) {
        throw new Error(
          'Please enter a valid HTTPS URL (https://...) or internal path (/...).'
        );
      }
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const authUserId = sessionData?.session?.user?.id;
    if (!authUserId) {
      throw new Error('Unauthorized: Please sign in as an active administrator.');
    }

    const { data, error } = await supabase
      .from('site_settings')
      .upsert(
        {
          key: 'global_announcement',
          value: cleaned,
          updated_by: authUserId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      )
      .select('value, updated_at')
      .single();

    if (error) {
      throw new Error(error.message || 'Failed to save announcement settings.');
    }

    const websiteUrl = import.meta.env.VITE_WEBSITE_URL;
    if (websiteUrl) {
      fetch(`${websiteUrl.replace(/\/$/, '')}/api/revalidate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'SiteSettings' }),
      }).catch(() => {});
    }

    return {
      settings: data.value as TelegramAnnouncementSettings,
      updatedAt: data.updated_at,
    };
  },
};
