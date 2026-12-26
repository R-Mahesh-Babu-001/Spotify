import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { z } from 'zod/mini';
import { api, unwrap } from '@/lib/api/client';
import { startSession } from '@/lib/api/session';
import { useAppConfig } from '@/features/shell/app-config';
import { AuthForm, AuthLayout, linkClass, secondClass } from './auth-form';

// Zod would otherwise make code from text, which the security policy forbids.
z.config({ jitless: true });

const email = z.email('Enter a valid email address.');
const newPassword = z
  .string()
  .check(z.minLength(10, 'Use at least 10 characters.'), z.maxLength(128, 'Use at most 128 characters.'));

const loginSchema = z.object({
  email,
  password: z.string().check(z.minLength(1, 'Enter your password.')),
});
const signupSchema = z.object({
  display_name: z
    .string()
    .check(z.trim(), z.minLength(1, 'Enter your name.'), z.maxLength(80, 'Use at most 80 characters.')),
  email,
  password: newPassword,
});

function LoginForm({ admin = false }: { admin?: boolean }) {
  return (
    <AuthForm
      schema={loginSchema}
      defaults={{ email: '', password: '' }}
      fields={[
        {
          name: 'email',
          label: 'Email',
          type: 'email',
          autoComplete: 'username',
        },
        {
          name: 'password',
          label: 'Password',
          type: 'password',
          autoComplete: 'current-password',
        },
      ]}
      submitLabel={admin ? 'Sign in as admin' : 'Log in'}
      onSubmit={async (values) => {
        startSession(await unwrap(api.POST('/api/v1/auth/login', { body: { ...values, admin } })));
      }}
    />
  );
}

export function LoginPage() {
  const { search } = useLocation();
  const { allowSignups } = useAppConfig();
  return (
    <AuthLayout title="Log in" intro="Welcome back. Pick up where you left off.">
      <LoginForm />
      <Link to="/forgot-password" className={`${linkClass} self-center`}>
        Forgot password?
      </Link>
      <div className="space-y-3 border-t border-line pt-6">
        {allowSignups && (
          <>
            <p className="text-center text-body-md text-muted">New here?</p>
            <Link to={`/signup${search}`} className={secondClass}>
              Create an account
            </Link>
          </>
        )}
        <Link to="/login/admin" className={secondClass}>
          Admin sign in
        </Link>
      </div>
    </AuthLayout>
  );
}

/** The server refuses accounts without an admin role here. */
export function AdminLoginPage() {
  return (
    <AuthLayout title="Admin sign in" intro="Only for admins of this app.">
      <LoginForm admin />
      <Link to="/login" className={`${linkClass} self-center`}>
        Back to normal login
      </Link>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { search } = useLocation();
  const { name, allowSignups } = useAppConfig();
  if (!allowSignups) {
    return (
      <AuthLayout title="Sign up is closed" intro={`${name} isn’t taking new accounts right now.`}>
        <Link to="/login" className={linkClass}>
          Back to login
        </Link>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Create an account">
      <AuthForm
        schema={signupSchema}
        defaults={{ display_name: '', email: '', password: '' }}
        fields={[
          { name: 'display_name', label: 'Name', autoComplete: 'name' },
          {
            name: 'email',
            label: 'Email',
            type: 'email',
            autoComplete: 'username',
          },
          {
            name: 'password',
            label: 'Password',
            type: 'password',
            autoComplete: 'new-password',
            hint: 'At least 10 characters.',
          },
        ]}
        submitLabel="Sign up"
        onSubmit={async (body) => {
          startSession(await unwrap(api.POST('/api/v1/auth/signup', { body })));
        }}
      />
      <p className="text-body-sm text-muted">
        {name} records the songs you play, how long you listen, what you skip and how long you use the app. It uses this for
        your history, for suggestions and for statistics that the owner of this app can see.{' '}
        <Link to="/privacy" className="text-accent underline underline-offset-4">
          Read what is recorded
        </Link>
      </p>
      <Link to={`/login${search}`} className={secondClass}>
        I already have an account
      </Link>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { name, sendsEmail } = useAppConfig();
  if (!sendsEmail) {
    return (
      <AuthLayout title="Forgot password" intro={`${name} can’t send emails yet. Ask the owner of the app for help.`}>
        <Link to="/login" className={linkClass}>
          Back to login
        </Link>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title={sent ? 'Check your email' : 'Forgot password'}
      intro={
        sent
          ? 'If this address has an account, a link is on its way. It works for 30 minutes.'
          : 'We’ll email you a link to choose a new one.'
      }
    >
      {!sent && (
        <AuthForm
          schema={z.object({ email })}
          defaults={{ email: '' }}
          fields={[
            {
              name: 'email',
              label: 'Email',
              type: 'email',
              autoComplete: 'username',
            },
          ]}
          submitLabel="Send link"
          onSubmit={async (body) => {
            await unwrap(api.POST('/api/v1/auth/password/forgot', { body }));
            setSent(true);
          }}
        />
      )}
      <Link to="/login" className={linkClass}>
        Back to login
      </Link>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  // The token is after "#", so it is never sent to a server with the page request.
  const token = new URLSearchParams(useLocation().hash.slice(1)).get('token');
  const [done, setDone] = useState(false);
  if (!token || done) {
    return (
      <AuthLayout
        title={done ? 'Password changed' : 'This link is incomplete'}
        intro={
          done
            ? 'You were logged out on all devices. Log in with the new password.'
            : 'Open the link from the email again, or ask for a new one.'
        }
      >
        <Link to={done ? '/login' : '/forgot-password'} className={linkClass}>
          {done ? 'Log in' : 'Get a new link'}
        </Link>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Choose a new password">
      <AuthForm
        schema={z.object({ password: newPassword })}
        defaults={{ password: '' }}
        fields={[
          {
            name: 'password',
            label: 'New password',
            type: 'password',
            autoComplete: 'new-password',
            hint: 'At least 10 characters.',
          },
        ]}
        submitLabel="Save password"
        onSubmit={async ({ password }) => {
          await unwrap(
            api.POST('/api/v1/auth/password/reset', {
              body: { token, password },
            }),
          );
          setDone(true);
        }}
      />
    </AuthLayout>
  );
}
