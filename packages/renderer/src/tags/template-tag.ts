import type { PageContext } from '../site/page-view.ts';

export interface TemplateTag {
  readonly name: string;
  /** Dönen HTML kaçışlanmadan basılır; değerleri kaçışlamak etiketin sorumluluğudur. */
  render(context: PageContext, argument: string): string;
}
