// Renders docs/mldsa-account.mdx, the page proposed for stellar-docs, with stand-ins
// for the Docusaurus components it uses (Danger, Tabs, Tab) and links resolved
// against developers.stellar.org.
import { Children, type ComponentProps, type ReactElement, type ReactNode, isValidElement, useEffect, useRef, useState } from 'react';
import { ArrowLeftIcon, FileTextIcon, LinkIcon, OctagonAlertIcon } from 'lucide-react';
import type { MDXComponents } from 'mdx/types';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ModeToggle } from '../components/mode-toggle.tsx';
import Content, { frontmatter } from '../../../docs/mldsa-account.mdx';

/** Where the page will live; relative links in the MDX resolve against it. */
const DOCS_URL = 'https://developers.stellar.org/docs/build/smart-contracts/example-contracts/mldsa-account';

const slug = (text: string) => text.toLowerCase().replace(/`/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}


function Heading({ level, children }: { level: 2 | 3; children?: ReactNode }) {
  const id = slug(textOf(children));
  const Tag = level === 2 ? 'h2' : 'h3';
  return (
    <Tag id={id} className={cn('group scroll-mt-20 font-semibold tracking-tight', level === 2 ? 'mt-10 border-b pb-2 text-2xl' : 'mt-6 text-lg')}>
      <a href={`#${id}`} className="inline-flex items-center gap-2">
        {children}
        <LinkIcon className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </a>
    </Tag>
  );
}

function CodeBlock({ children }: ComponentProps<'pre'>) {
  const code = Children.only(children) as ReactElement<{ 'data-title'?: string; children?: ReactNode }>;
  const title = code.props['data-title'];
  return (
    <Card className="gap-0 py-0">
      {title && (
        <div className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2 font-mono text-xs break-all text-muted-foreground">
          <FileTextIcon className="size-3.5 shrink-0" aria-hidden="true" />{title}
        </div>
      )}
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed [tab-size:4]"><code>{code.props.children}</code></pre>
    </Card>
  );
}

function Danger({ children }: { children?: ReactNode }) {
  return (
    <Alert variant="destructive">
      <OctagonAlertIcon />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

function Tab({ children }: { title: string; children?: ReactNode }) {
  return <>{children}</>;
}

function Tabs({ children }: { children?: ReactNode }) {
  const tabs = Children.toArray(children).filter(isValidElement) as ReactElement<{ title: string; children?: ReactNode }>[];
  const [active, setActive] = useState(0);
  return (
    <div className="flex flex-col gap-2">
      <div role="tablist" className="flex gap-1 border-b">
        {tabs.map((t, i) => (
          <button
            key={t.props.title}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => setActive(i)}
            className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm transition-colors', i === active ? 'border-foreground font-medium' : 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            {t.props.title}
          </button>
        ))}
      </div>
      <div role="tabpanel">{tabs[active]}</div>
    </div>
  );
}

function Link({ href = '', children, ...props }: ComponentProps<'a'>) {
  const resolved = href.startsWith('.') ? new URL(href, DOCS_URL).toString() : href;
  const external = /^https?:/.test(resolved);
  return (
    <a href={resolved} {...props} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})} className="font-medium underline underline-offset-4">
      {children}
    </a>
  );
}

const components: MDXComponents = {
  h2: (p) => <Heading level={2} {...p} />,
  h3: (p) => <Heading level={3} {...p} />,
  p: (p) => <p className="leading-7" {...p} />,
  a: Link,
  pre: CodeBlock,
  code: (p) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]" {...p} />,
  ul: (p) => <ul className="ml-6 flex list-disc flex-col gap-2 leading-7" {...p} />,
  ol: (p) => <ol className="ml-6 flex list-decimal flex-col gap-2 leading-7 marker:text-muted-foreground" {...p} />,
  table: (p) => <Card className="overflow-x-auto py-0"><table className="w-full text-sm" {...p} /></Card>,
  th: (p) => <th className="border-b bg-muted/50 px-3 py-2 text-left font-medium" {...p} />,
  td: (p) => <td className="border-b px-3 py-2 tabular-nums" {...p} />,
  img: (p) => <img className="inline-block h-8" {...p} />,
  Danger,
  Tabs,
  Tab,
};

export function DocsPage() {
  // The "On this page" list: the rendered h2 headings.
  const mainRef = useRef<HTMLElement>(null);
  const [toc, setToc] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    const hs = mainRef.current?.querySelectorAll('h2[id]') ?? [];
    setToc([...hs].map((h) => ({ id: h.id, title: h.textContent ?? '' })));
  }, []);
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 md:px-8">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Badge variant="outline">Draft</Badge>
            <span className="truncate text-muted-foreground">Proposed for the Stellar docs example contracts.</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="sm" render={<a href="./" />} nativeButton={false}><ArrowLeftIcon data-icon="inline-start" />Interactive demo</Button>
            <ModeToggle />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 md:px-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label="On this page">
          <div className="sticky top-20 pt-10">
            <p className="mb-3 text-sm font-medium">On this page</p>
            <ol className="flex flex-col gap-2 border-l text-sm">
              {toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="-ml-px block border-l border-transparent pl-3 text-muted-foreground transition-colors hover:border-foreground hover:text-foreground">{t.title}</a></li>)}
            </ol>
          </div>
        </nav>
        <main ref={mainRef} className="flex max-w-3xl min-w-0 flex-col gap-4 py-10">
          <p className="text-sm text-muted-foreground">Example contracts</p>
          <h1 className="scroll-m-20 text-4xl font-semibold tracking-tight text-balance">{frontmatter.title}</h1>
          <Content components={components} />
        </main>
      </div>
      <Separator />
      <footer className="mx-auto max-w-6xl px-4 py-6 text-xs text-muted-foreground md:px-8">
        Draft rendered from docs/mldsa-account.mdx. Example code, not audited.
      </footer>
    </>
  );
}
