import type { Metadata } from "next"
import { LegalPage, Mail, Section } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Privacy Policy · ReelShelf",
  description: "What ReelShelf collects, why, who it is shared with, and your rights.",
}

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="ReelShelf lets you track and review films, TV and books, build shelves and share them with friends. This policy explains what we collect when you use the ReelShelf app or website, why, who we share it with, and the choices you have. We never sell your data and we don't use it for advertising."
    >
      <Section title="Who we are">
        <p>
          ReelShelf is run by Ishaan Kumar, an individual based in the United Kingdom (&ldquo;ReelShelf&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).
          We are the controller of your personal data under UK data protection law. For anything in this policy, email <Mail />.
        </p>
      </Section>

      <Section title="What we collect">
        <ul>
          <li><strong>Account details:</strong> your email address, password (stored only as a secure hash by our authentication provider), username and the invite code you joined with.</li>
          <li><strong>Profile:</strong> anything you add, such as a display name, profile picture, bio, website link, favourite titles and genres, and your Mount Rushmore picks.</li>
          <li><strong>What you log and create:</strong> diary entries, ratings, reviews, spoiler flags, viewing details (for example &ldquo;watched in cinema&rdquo;), shelves, your watchlist and reading shelf, likes, comments and achievements.</li>
          <li><strong>Social activity:</strong> who you follow, who follows you, and your privacy settings.</li>
          <li><strong>Messages:</strong> direct messages and group chats, including titles you share in them. We store them so they can be delivered and shown to the people in the conversation.</li>
          <li><strong>Imports:</strong> if you import a Letterboxd export, the titles, dates, ratings and reviews in that file.</li>
          <li><strong>Reports and bug reports:</strong> what you send us when you report a message or a problem.</li>
          <li><strong>Notifications:</strong> if you turn on push notifications, a device token so we can send them.</li>
          <li><strong>Technical data:</strong> crash reports and a small set of usage events (for example &ldquo;signed up&rdquo; or &ldquo;logged a title&rdquo;) linked to your account ID, plus the IP address and device details that servers receive with any request. We remove personal details such as emails from crash reports and usage events before they are sent.</li>
        </ul>
      </Section>

      <Section title="How we use it, and our legal basis">
        <ul>
          <li><strong>To provide ReelShelf</strong> (your account, diary, shelves, profile, messages and recommendations): this is necessary to perform our agreement with you.</li>
          <li><strong>To keep ReelShelf safe and working</strong> (preventing abuse, reviewing reports, fixing crashes, understanding which features are used): our legitimate interests in running a secure, useful service.</li>
          <li><strong>To send push notifications</strong>: your consent, which you can withdraw at any time in Settings or your phone&rsquo;s settings.</li>
          <li><strong>To meet legal obligations</strong>, such as responding to lawful requests.</li>
        </ul>
      </Section>

      <Section title="What other people can see">
        <p>
          Your username, profile, reviews, ratings, public shelves and activity are visible to other people, including people who aren&rsquo;t signed in,
          unless you make your profile private in Settings. Unlisted shelves can be opened only by people with the link, and private shelves only by you.
          Messages are visible only to the people in that conversation, except when a message is reported, when we may review it.
        </p>
      </Section>

      <Section title="Who we share it with">
        <p>We share data only with the services that help us run ReelShelf, and only what each one needs:</p>
        <ul>
          <li><strong>Supabase</strong>: database, sign-in and file storage, hosted in the EU (Ireland).</li>
          <li><strong>Vercel</strong>: hosting for the ReelShelf website.</li>
          <li><strong>Expo and Apple</strong>: delivery of push notifications to your device.</li>
          <li><strong>Sentry</strong>: crash reporting.</li>
          <li><strong>PostHog</strong>: product usage events.</li>
          <li><strong>The Movie Database (TMDB), Google Books and Open Library</strong>: film, TV and book information and artwork. Your device loads images directly from them, so they receive your IP address, but not your account details.</li>
        </ul>
        <p>
          We may also disclose data if the law requires it, to protect people&rsquo;s safety, or as part of a sale or transfer of ReelShelf, in which case this policy would continue to apply.
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
      </Section>

      <Section title="International transfers">
        <p>
          Some of these providers are based in, or process data in, the United States. Where data leaves the UK, we rely on the protections UK law allows,
          such as the UK&ndash;US data bridge or standard contractual clauses with the provider.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          We keep your data while your account exists. You can delete your account at any time in Settings &rarr; Delete Account. This permanently deletes
          your account, profile, profile picture, diary, reviews, shelves, follows and comments. Messages you sent stay in the conversations they were sent to,
          so the other people can still read them, but they are no longer linked to your name. Bug reports you sent and reports made about messages are kept, without your name, so we can act on them. Copies in our providers&rsquo; backups and logs are removed as those
          backups and logs expire.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          Under UK data protection law you can ask to access, correct, delete or receive a copy of your data, to restrict or object to how we use it, and to
          withdraw consent. Email <Mail /> and we will reply within one month. You can also complain to the Information Commissioner&rsquo;s Office
          (ico.org.uk), though we&rsquo;d appreciate the chance to sort it out first.
        </p>
      </Section>

      <Section title="Children">
        <p>
          ReelShelf is for people aged 13 and over. If we learn that someone under 13 has an account, we will delete it. If you think this has happened,
          email <Mail />.
        </p>
      </Section>

      <Section title="Cookies and local storage">
        <p>
          The website uses only the cookies and browser storage it needs to keep you signed in and to remember items such as your watchlist on that device.
          We don&rsquo;t use advertising or cross-site tracking cookies.
        </p>
      </Section>

      <Section title="Security">
        <p>
          Data is sent over encrypted connections, access to it is restricted by account, and passwords are never stored in readable form. No service can
          be perfectly secure, so please use a password you don&rsquo;t use anywhere else.
        </p>
      </Section>

      <Section title="Changes to this policy">
        <p>
          If we change this policy, we&rsquo;ll update the date at the top, and for significant changes we&rsquo;ll let you know in the app before they take effect.
        </p>
      </Section>
    </LegalPage>
  )
}
