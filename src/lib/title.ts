import type { Metadata } from "next";
import { getAppDetail, getVocab } from "@/lib/data";
import type { Vocab } from "@/lib/vocab";

/** The browser tab's title for a page, in the site's own words. The layout adds the site's name after it. */
export const pageTitle = (name: string | ((v: Vocab) => string)) => async (): Promise<Metadata> => ({ title: typeof name === "string" ? name : name(await getVocab()) });

/** "Billing Hub: Health" for one tab of an app. */
export const appTitle =
  (tab?: string | ((v: Vocab) => string)) =>
  async ({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> => {
    const [detail, v] = await Promise.all([getAppDetail((await params).code), getVocab()]);
    if (!detail) return {};
    return { title: tab ? `${detail.app.name}: ${typeof tab === "string" ? tab : tab(v)}` : detail.app.name };
  };

/** The name of one person, technology or document. */
export const recordTitle =
  (read: (id: string) => Promise<string | undefined>) =>
  async ({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> => {
    const { id } = await params;
    const name = /^[0-9a-f-]{36}$/i.test(id) ? await read(id) : undefined;
    return name ? { title: name } : {};
  };
