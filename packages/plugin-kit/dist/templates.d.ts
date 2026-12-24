export interface ScaffoldOptions {
    repoRoot: string;
    slug: string;
    name: string;
    description: string;
    template: 'react' | 'vanilla';
    mode: 'view' | 'inline' | 'both';
}
export declare function scaffoldPlugin(options: ScaffoldOptions): string;
