import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { stillMotion } from "./onScreen";

/** Smooth scrolling and entrances for the wishlist page. Returns the undo. */
export function startMotion(root: HTMLElement): () => void {
  gsap.registerPlugin(ScrollTrigger, SplitText);
  const still = stillMotion();
  const gone = new AbortController();
  const { signal } = gone;

  let lenis: Lenis | null = null;
  const smooth = (time: number) => lenis?.raf(time * 1000);
  if (!still) {
    lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.9 });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(smooth);
    gsap.ticker.lagSmoothing(0);
  }

  // Links within the page glide, and leave room for the top bar.
  root.addEventListener(
    "click",
    (e) => {
      const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
      const target = link && root.querySelector<HTMLElement>(link.getAttribute("href")!);
      if (!target) return;
      e.preventDefault();
      if (lenis) lenis.scrollTo(target, { offset: -90, duration: 1.4 });
      else target.scrollIntoView({ block: "start" });
      if (target.id === "wish-card") {
        setTimeout(() => target.querySelector<HTMLElement>("input")?.focus({ preventScroll: true }), still ? 0 : 900);
      }
    },
    { signal },
  );

  const onScroll = () => root.classList.toggle("is-scrolled", window.scrollY > 40);
  window.addEventListener("scroll", onScroll, { passive: true, signal });
  onScroll();

  // Looping CSS animations rest while they are off screen.
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("offscreen", !e.isIntersecting)), {
    rootMargin: "100px 0px",
  });
  root.querySelectorAll(".art, .final-ring, .final-row, .w-hero").forEach((el) => io.observe(el));

  root.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => ScrollTrigger.refresh(), { signal }));

  const ctx = gsap.context(() => {}, root);
  if (!still) {
    void document.fonts.ready.then(() => {
      if (!signal.aborted) ctx.add(entrances);
    });
  }

  function entrances() {
    // Headings rise line by line from behind a mask.
    root.querySelectorAll<HTMLElement>(".split").forEach((el) => {
      const { lines } = SplitText.create(el, { type: "lines", mask: "lines", linesClass: "ln" });
      const inHero = !!el.closest(".w-hero");
      gsap.from(lines, {
        yPercent: 110,
        duration: 1.1,
        stagger: 0.1,
        ease: "expo.out",
        delay: inHero ? 0.15 : 0,
        scrollTrigger: inHero ? undefined : { trigger: el, start: "top 85%" },
      });
    });

    const arrive = (target: gsap.TweenTarget, from: gsap.TweenVars, trigger: gsap.DOMTarget, start: string) =>
      gsap.from(target, { autoAlpha: 0, duration: 0.8, ease: "power3.out", ...from, scrollTrigger: { trigger, start } });

    gsap
      .timeline({ defaults: { ease: "power3.out" } })
      .from(".topbar", { y: -16, autoAlpha: 0, duration: 0.7 })
      .from(".w-hero .status", { y: 12, autoAlpha: 0, duration: 0.6 }, "<0.1")
      .from(".w-hero .lede, .w-index li", { y: 16, autoAlpha: 0, duration: 0.7, stagger: 0.07 }, "<0.35")
      .from(".letter", { y: 50, rotate: 2.5, autoAlpha: 0, duration: 1.2, ease: "expo.out" }, "<-0.2");

    arrive(".w-facts li", { y: 24, stagger: 0.1 }, ".w-facts", "top 88%");
    root.querySelectorAll<HTMLElement>("[data-count]").forEach((b) => {
      const n = { v: 0 };
      gsap.to(n, {
        v: Number(b.dataset.count),
        duration: 1.6,
        ease: "power2.out",
        scrollTrigger: { trigger: b, start: "top 90%" },
        onUpdate: () => (b.textContent = String(Math.round(n.v))),
      });
    });

    root.querySelectorAll<HTMLElement>(".feature").forEach((f) => {
      const art = f.querySelector(".art");
      arrive(f.querySelectorAll(".feature-copy > p:not(.eyebrow), .ticks li"), { y: 18, stagger: 0.07 }, f, "top 72%");
      arrive(f.querySelector(".eyebrow"), { x: -10, duration: 0.6 }, f, "top 78%");
      arrive(art, { y: 70, duration: 1.3, ease: "expo.out" }, f, "top 78%");
      gsap.to(art, { yPercent: -6, ease: "none", scrollTrigger: { trigger: f, start: "top bottom", end: "bottom top", scrub: true } });
    });
    arrive(".holo-picker li", { y: 14, stagger: 0.08, duration: 0.7 }, "#talk", "top 70%");
    arrive(".b3", { y: -36, duration: 1.3 }, "#books", "top 70%"); // together: none leads
    arrive(".mem-frame", { scale: 0.94, duration: 1.3, ease: "expo.out" }, "#memorial", "top 72%");
    arrive(".voice-meta, .voice-foot", { y: 20, stagger: 0.12, duration: 0.9, delay: 0.3 }, "#memorial", "top 72%");
    gsap.fromTo(
      ".mem-move",
      { yPercent: -2.6 },
      { yPercent: 2.6, ease: "none", scrollTrigger: { trigger: "#memorial", start: "top bottom", end: "bottom top", scrub: true } },
    );
    arrive(".faq details", { y: 20, stagger: 0.08 }, ".faq-list", "top 82%");
    // Settles inward from just outside, so the faces never pass over the words.
    arrive(".final-ring", { scale: 1.12, duration: 1.6, ease: "expo.out" }, ".w-final", "top 75%");
    arrive(".final-actions .btn", { y: 16, stagger: 0.1 }, ".w-final", "top 65%");
    ScrollTrigger.refresh();
  }

  return () => {
    gone.abort();
    io.disconnect();
    ctx.revert();
    gsap.ticker.remove(smooth);
    gsap.ticker.lagSmoothing(500, 33);
    lenis?.destroy();
  };
}

/** The wax seal lands on the letter. Returns the undo. */
export function sealLetter(letter: HTMLElement): () => void {
  if (stillMotion()) return () => {};
  const ctx = gsap.context(() => {
    gsap
      .timeline()
      .fromTo(".seal", { scale: 2.4, rotate: -25, autoAlpha: 0 }, { scale: 1, rotate: -8, autoAlpha: 1, duration: 0.7, ease: "back.out(2.2)" })
      .from(".letter-success > :not(.seal)", { y: 14, autoAlpha: 0, stagger: 0.08, duration: 0.6, ease: "power3.out" }, "<0.3");
  }, letter);
  return () => ctx.revert();
}
