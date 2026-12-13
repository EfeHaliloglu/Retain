/** Dil dosyalarının ortak biçimi: `tr` anahtarları esas, değerler serbest metin. */
type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

export type Strings = Widen<typeof import('./tr').tr>;
