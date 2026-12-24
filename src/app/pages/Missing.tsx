import { Footer, Header } from '../parts/Page';

export function Missing() {
  return (
    <>
      <Header title="No page here" />
      <main className="words">
        <section>
          <p className="lead">This address didn’t finish. The race did.</p>
          <p className="actions">
            <a className="button main" href="/">
              Watch the race
            </a>
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
