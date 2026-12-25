import { zodResolver } from '@hookform/resolvers/zod';
import type { ReactNode } from 'react';
import { type DefaultValues, type FieldValues, type Path, useForm } from 'react-hook-form';
import type { z } from 'zod/mini';
import { Button } from '@/components/ui/button';
import { CircleAlert } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { appName, useAppConfig } from '@/features/shell/app-config';
import { BrandMark } from '@/features/shell/brand';
import { ApiError } from '@/lib/api/client';

export function AuthLayout({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  const { name } = useAppConfig();
  return (
    <div className="min-h-dvh desk:grid desk:grid-cols-2">
      <aside aria-hidden="true" className="hidden place-content-center justify-items-center gap-6 bg-surface p-8 desk:grid">
        <BrandMark size="huge" />
        <p className="text-headline-lg">{name}</p>
        <p className="text-body-lg text-muted">Your music, with or without internet.</p>
      </aside>
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-center gap-3 text-center desk:hidden">
          <BrandMark size="hero" />
          <p className="text-headline-sm font-bold tracking-tight">{name}</p>
        </div>
        <div className="space-y-1 text-center desk:text-left">
          <h1 className="text-headline-lg">{title}</h1>
          {intro && <p className="text-body-md text-muted">{intro}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}

export const linkClass = 'inline-flex min-h-touch items-center text-label-lg text-accent underline-offset-4 over:underline';

/** For the other way in, below the form. */
export const secondClass =
  'flex min-h-12 items-center justify-center rounded-full bg-raised px-5 text-label-lg transition active:scale-95 over:bg-highest';

type Field<T> = {
  name: Path<T & FieldValues>;
  label: string;
  type?: 'text' | 'email' | 'password';
  autoComplete: string;
  hint?: string;
};

type AuthFormProps<T extends FieldValues> = {
  schema: z.ZodMiniType<T, T>;
  defaults: DefaultValues<T>;
  fields: Field<T>[];
  submitLabel: string;
  onSubmit: (values: T) => Promise<void>;
};

/** One form for all account pages: checks before sending, then shows what the server says. */
export function AuthForm<T extends FieldValues>({ schema, defaults, fields, submitLabel, onSubmit }: AuthFormProps<T>) {
  const { register, handleSubmit, setError, formState } = useForm<T>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });
  const { errors, isSubmitting } = formState;

  const submit = handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      for (const { field, message } of known?.fields ?? []) {
        const name = fields.find((item) => field === `body.${item.name}`)?.name;
        if (name) setError(name, { message });
      }
      const message = known?.message ?? `Couldn’t reach ${appName()}. Check your connection.`;
      if (!known?.fields.length) setError('root', { message });
    }
  });

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {errors.root?.message && (
        <p role="alert" className="flex items-start gap-2 rounded-panel bg-surface p-3 text-body-md text-error">
          <CircleAlert className="size-5 shrink-0" />
          {errors.root.message}
        </p>
      )}
      {fields.map(({ name, label, type = 'text', autoComplete, hint }) => {
        const message = errors[name]?.message;
        return (
          <Input
            key={name}
            label={label}
            type={type}
            autoComplete={autoComplete}
            hint={hint}
            error={typeof message === 'string' ? message : undefined}
            {...register(name as Path<T>)}
          />
        );
      })}
      <Button type="submit" loading={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
