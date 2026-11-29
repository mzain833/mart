
import {
  ArrowRight,
  ShieldCheck,
  ShoppingBag,
  PackageCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";

import MainLayout from "../layouts/MainLayout";

import "./about.css";

const VALUES = [
  {
    icon: ShoppingBag,
    number: "01",
    title: "Thoughtful Shopping",
    description:
      "A carefully organized shopping experience that makes discovering everyday products simple and convenient.",
  },
  {
    icon: ShieldCheck,
    number: "02",
    title: "Trust & Security",
    description:
      "We prioritize secure customer experiences and responsible handling of shopping and order information.",
  },
  {
    icon: PackageCheck,
    number: "03",
    title: "Reliable Experience",
    description:
      "From product discovery to order confirmation, every step is designed to be clear and dependable.",
  },
  {
    icon: Sparkles,
    number: "04",
    title: "Modern Living",
    description:
      "We aim to bring useful products and thoughtful choices closer to your everyday lifestyle.",
  },
];

export default function AboutPage() {
  return (
    <MainLayout>
      <main className="about-page">
        <section className="about-hero">
          <div className="about-container">
            <span className="about-eyebrow">
              GET TO KNOW US
            </span>

            <h1>
              Shopping Made
              <span> Smarter.</span>
            </h1>

            <p>
              Discover a better way to shop with NexaMart.
              Thoughtfully selected products, a convenient
              shopping journey, and an experience designed
              around modern everyday living.
            </p>

            <div className="about-hero-actions">
              <Link to="/shop" className="about-primary-button">
                Explore Collection
                <ArrowRight size={17} />
              </Link>

              <Link to="/contact" className="about-secondary-link">
                Get in Touch
              </Link>
            </div>

            <div className="about-hero-note">
              <span />
              A smarter way to discover, explore and shop.
            </div>
          </div>

          <div className="about-hero-decoration" aria-hidden="true">
            <span>N</span>
          </div>
        </section>

        <section className="about-intro">
          <div className="about-container about-intro-grid">
            <div>
              <span className="about-eyebrow">
                OUR STORY
              </span>

              <h2>
                More than shopping.
                <span> A better experience.</span>
              </h2>
            </div>

            <div className="about-intro-copy">
              <p>
                NexaMart is an online shopping platform built
                to make product discovery and purchasing more
                convenient. Our focus is to bring customers
                a clear, dependable and easy-to-use storefront.
              </p>

              <p>
                From exploring categories and discovering
                products to managing your cart and placing
                orders, we aim to make every interaction
                straightforward and enjoyable.
              </p>
            </div>
          </div>
        </section>

        <section className="about-mission">
          <div className="about-container">
            <div className="about-mission-card">
              <span className="about-eyebrow">
                OUR PURPOSE
              </span>

              <h2>
                Making everyday shopping
                <span> simpler and better.</span>
              </h2>

              <p>
                Our vision is to deliver a dependable,
                secure and maintainable online shopping
                experience where customers can discover
                products, shop with confidence and manage
                their orders conveniently.
              </p>
            </div>
          </div>
        </section>

        <section className="about-values">
          <div className="about-container">
            <div className="about-section-heading">
              <span className="about-eyebrow">
                WHAT MATTERS TO US
              </span>

              <h2>
                The values behind
                <span> NexaMart.</span>
              </h2>

              <p>
                The principles that shape our platform
                and customer experience.
              </p>
            </div>

            <div className="about-values-grid">
              {VALUES.map(({ icon: Icon, number, title, description }) => (
                <article className="about-value-card" key={number}>
                  <div className="about-value-top">
                    <span>{number}</span>
                    <Icon size={23} strokeWidth={1.7} />
                  </div>

                  <h3>{title}</h3>

                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="about-cta">
          <div className="about-container">
            <div className="about-cta-content">
              <span className="about-eyebrow">
                YOUR NEXT DISCOVERY STARTS HERE
              </span>

              <h2>
                Ready to explore
                <span> NexaMart?</span>
              </h2>

              <p>
                Explore our collection and discover a
                smarter way to shop.
              </p>

              <Link to="/shop" className="about-primary-button">
                Start Shopping
                <ArrowRight size={17} />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </MainLayout>
  );
}
