import type { Metadata } from "next"
import Link from "next/link"
import { LegalPage, Mail, Section } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Terms of Service · ReelShelf",
  description: "The rules for using ReelShelf.",
}

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="These terms are the agreement between you and ReelShelf when you use the ReelShelf app or website. By creating an account or using ReelShelf, you agree to them. Please read them alongside our Privacy Policy."
    >
      <Section title="Who we are">
        <p>ReelShelf is run by Ishaan Kumar, an individual based in the United Kingdom. Contact: <Mail />.</p>
      </Section>

      <Section title="Who can use ReelShelf">
        <p>
          You must be 13 or older. While ReelShelf is in beta, joining needs an invite code. You are responsible for keeping your password safe and for what
          happens on your account. Give accurate details, and use one account per person.
        </p>
      </Section>

      <Section title="Your content">
        <p>
          You own what you post: reviews, ratings, shelves, comments, messages and profile details. So that ReelShelf can work, you give us a worldwide,
          non-exclusive, royalty-free licence to store, display and share that content within ReelShelf according to your privacy settings, and to show your
          public content to other people, including on the website. This licence ends when you delete the content or your account, except for messages you
          sent, which stay with the people you sent them to, and copies in backups until they expire.
        </p>
        <p>Only post content you have the right to post.</p>
      </Section>

      <Section title="Community rules">
        <p>Don&rsquo;t use ReelShelf to:</p>
        <ul>
          <li>harass, bully, threaten or impersonate anyone;</li>
          <li>post hate speech, sexual content involving minors, or content that encourages violence or self-harm;</li>
          <li>post spoilers without marking them, spam, or misleading content;</li>
          <li>share other people&rsquo;s private information;</li>
          <li>break the law or infringe anyone&rsquo;s rights, including copyright;</li>
          <li>interfere with ReelShelf, scrape it, or get around its security or invite system.</li>
        </ul>
        <p>
          You can block people and report messages in the app, or email <Mail /> to report anything else. We may remove content or suspend or close
          accounts that break these rules. Where reasonable, we&rsquo;ll tell you why.
        </p>
      </Section>

      <Section title="Film, TV and book information">
        <p>
          Titles, artwork and descriptions come from The Movie Database (TMDB), Google Books and Open Library, and belong to their owners. This product uses
          the TMDB API but is not endorsed or certified by TMDB. Information may occasionally be incomplete or out of date.
        </p>
      </Section>

      <Section title="The service">
        <p>
          ReelShelf is free and currently in beta. Features may change, be added or be removed, and the service may sometimes be unavailable. We provide it
          as it is, and we don&rsquo;t promise it will be error-free. Keep your own copies of anything important to you.
        </p>
      </Section>

      <Section title="Liability">
        <p>
          Nothing in these terms limits liability that can&rsquo;t be limited by law, including for death or personal injury caused by negligence, or for
          fraud. Otherwise, we aren&rsquo;t liable for losses that weren&rsquo;t foreseeable, for loss of data or profits, or for content posted by other
          people. If you live in the UK, you keep all your legal rights as a consumer.
        </p>
      </Section>

      <Section title="Ending your account">
        <p>
          You can delete your account at any time in Settings &rarr; Delete Account. We may suspend or close an account that seriously or repeatedly breaks
          these terms. What happens to your data is explained in the <Link href="/privacy" style={{ color: "#4fd1a5" }}>Privacy Policy</Link>.
        </p>
      </Section>

      <Section title="Changes to these terms">
        <p>
          We may update these terms as ReelShelf grows. We&rsquo;ll update the date at the top and, for significant changes, let you know in the app before
          they take effect. If you keep using ReelShelf after that, the new terms apply.
        </p>
      </Section>

      <Section title="Law">
        <p>These terms are governed by the law of England and Wales. If you live elsewhere in the UK, you can also bring claims in your local courts.</p>
      </Section>
    </LegalPage>
  )
}
