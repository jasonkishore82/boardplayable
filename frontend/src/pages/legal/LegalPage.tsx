import { Link } from 'react-router-dom'
import { Wordmark } from '../../components/Wordmark'
import { MIN_AGE } from '../../lib/ageGate'
import { LEGAL } from '../../lib/legal'
import styles from './LegalPage.module.css'

// /privacy and /terms. Open to everyone, signed in or not. They describe what the app actually does; keep them in step
// with the code (see also src/lib/consent.ts and src/lib/legal.ts).

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  return (
    <div className={styles.page}>
      <header className={styles.brand}>
        <Link to="/" aria-label="Board Playable">
          <Wordmark />
        </Link>
      </header>
      <main id="main" className={styles.body}>
        {kind === 'privacy' ? <Privacy /> : <Terms />}
        <LegalFooter />
      </main>
    </div>
  )
}

/** The links every sign-in and legal screen shows, with the copyright agent. */
export function LegalFooter() {
  return (
    <footer className={styles.footer}>
      <p>
        <Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms</Link> ·{' '}
        <Link to="/terms#copyright">Copyright &amp; DMCA</Link>
      </p>
      <p>
        Copyright agent: {LEGAL.dmcaAgent.name}, {LEGAL.dmcaAgent.email}, {LEGAL.dmcaAgent.address}
      </p>
    </footer>
  )
}

function Privacy() {
  return (
    <article className={styles.doc}>
      <h1>Privacy Policy</h1>
      <p className={styles.updated}>Last updated {LEGAL.updated}</p>

      <p>
        Board Playable is a small web games site run by {LEGAL.operator} (“we”). We collect as little as we can: an
        email address so you can sign in and keep your progress. We don’t sell or share your data, we don’t show ads,
        and we don’t use analytics, tracking cookies or session recording.
      </p>

      <h2>What we collect and why</h2>
      <ul>
        <li>
          <strong>Account:</strong> your email address, username and password (stored only as a secure hash), and when
          you joined. We use them to sign you in, keep your progress and send you sign-in or password-reset codes.
        </li>
        <li>
          <strong>Guest play:</strong> no email. We make a random username so you can play.
        </li>
        <li>
          <strong>Playing:</strong> game results, your chess rating, friends, friend requests, game invites and the chat
          messages you send to friends, so the games and the social features work.
        </li>
        <li>
          <strong>BPT tokens:</strong> your balances, bank PIN (stored only as a hash), loans and token history. BPT is
          play money: it can’t be bought, sold or cashed out.
        </li>
        <li>
          <strong>Sign-up codes:</strong> a one-way hash of each 6-digit code, kept with your email until it is used or
          replaced. Codes expire after 10 minutes.
        </li>
        <li>
          <strong>Age check:</strong> before you sign up or play as a guest, we ask your date of birth. We use it only to
          check you are {MIN_AGE} or over, then forget it. We keep only “passed” or “not passed” and the time, on your
          device, never with your email.
        </li>
      </ul>

      <h2>Kept only on your device</h2>
      <p>
        Your profile picture, background picture, theme, recent game history, age-check result and privacy choice are
        kept in your browser’s storage. They are not uploaded to us. Cricket nets can use your webcam to follow your hands:
        the video is processed in your browser and never leaves your device.
      </p>

      <h2>Cookies and similar storage</h2>
      <p>
        We use only storage that is strictly necessary for the site to work (your sign-in session and your settings).
        There are no tracking, advertising or analytics cookies. If we ever add optional analytics, it will be off until
        you opt in, it will never record what you type, and it will stay off for anyone under {MIN_AGE}.
      </p>

      <h2>Emails</h2>
      <p>
        We send only the emails you ask for: sign-up and password-reset codes. We don’t send marketing. If we ever do, we
        will ask first, and every one will have a one-click unsubscribe.
      </p>

      <h2>Who processes your data for us</h2>
      <p>
        Supabase (database and sign-in), Resend (sending code emails), Vercel (hosting the website) and our API server
        host. They process data only to run the service for us. Some of them store data outside your country, including
        in the United States, under standard contractual safeguards.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Until you delete your account. Deleting it removes your email, username, password, progress, ratings, friends,
        invites, chat messages, BPT records and any pending sign-up codes from our servers, and clears your profile
        picture and game history from the device you use. Guest profiles are kept until you delete them.
      </p>

      <h2>Your rights</h2>
      <p>
        You can see, download, correct or delete your data, and withdraw consent at any time. Download it from Settings
        (“Download my data”) and delete it from Settings (“Delete account”), or email {LEGAL.contactEmail}. Depending on
        where you live (for example the EU or UK under the GDPR, India under the DPDP Act, or California under the
        CCPA/CPRA), you can also complain to your data protection authority. We don’t sell or “share” personal data for
        advertising.
      </p>

      <h2>Children</h2>
      <p>
        Board Playable is for people aged {MIN_AGE} and over. We don’t knowingly collect data from anyone younger. If you
        think a child has given us their details, email {LEGAL.contactEmail} and we will delete them.
      </p>

      <h2>Contact</h2>
      <p>
        {LEGAL.operator}, {LEGAL.postalAddress}. Email {LEGAL.contactEmail}. Grievance officer (India):{' '}
        {LEGAL.grievanceOfficer}.
      </p>
    </article>
  )
}

function Terms() {
  return (
    <article className={styles.doc}>
      <h1>Terms of Use</h1>
      <p className={styles.updated}>Last updated {LEGAL.updated}</p>

      <p>
        These terms are between you and {LEGAL.operator}, who runs Board Playable. By using the site you agree to them
        and to our <Link to="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Who can use it</h2>
      <p>You must be {MIN_AGE} or over. Keep your password to yourself; you are responsible for your account.</p>

      <h2>Free to play, no payments</h2>
      <p>
        Board Playable is free. There are no purchases or subscriptions. BPT tokens are play money with no cash value:
        they can’t be bought, sold, traded for money or cashed out. Bets in games use play money only and can’t be
        exchanged for money or prizes.
      </p>

      <h2>Behaving well</h2>
      <p>
        Don’t harass, threaten or impersonate anyone, cheat, break the site or its security, or post anything unlawful or
        that you don’t have the right to share. We may remove content and suspend or close accounts that break these
        terms.
      </p>

      <h2>Your content</h2>
      <p>
        You keep the rights to the messages you send. You let us store and deliver them to the people you send them to.
        Your profile and background pictures stay on your device and are not shared with others.
      </p>

      <h2 id="copyright">Copyright and DMCA</h2>
      <p>
        If you think something on Board Playable infringes your copyright, or you want to report content, send a notice
        to our copyright agent with: your contact details, the work you say is infringed, where the material is on the
        site, a statement that you believe in good faith the use isn’t authorised, a statement that your notice is
        accurate and, under penalty of perjury, that you are the owner or authorised to act for them, and your physical
        or electronic signature.
      </p>
      <p>
        Copyright agent: {LEGAL.dmcaAgent.name}, {LEGAL.dmcaAgent.address}. Email{' '}
        <a href={`mailto:${LEGAL.dmcaAgent.email}?subject=Copyright%20or%20content%20report`}>{LEGAL.dmcaAgent.email}</a>.
        We remove infringing material, and close the accounts of repeat infringers.
      </p>

      <h2>Deleting your account</h2>
      <p>You can delete your account at any time from Settings. It removes your data as the Privacy Policy describes.</p>

      <h2>No warranty</h2>
      <p>
        The site is provided “as is”, without warranties. As far as the law allows, we are not liable for indirect or
        consequential losses, or for losing progress or play money. Nothing here limits rights you have by law as a
        consumer.
      </p>

      <h2>Changes and law</h2>
      <p>
        We may update these terms and will show the new date above. The laws of {LEGAL.governingLaw} apply, without
        taking away the protection of the law where you live.
      </p>

      <h2>Contact</h2>
      <p>
        {LEGAL.operator}, {LEGAL.postalAddress}. Email {LEGAL.contactEmail}.
      </p>
    </article>
  )
}
