import type { Metadata } from "next";
import Image from "next/image";
import { FileCheck2, Phone, Search, ShieldCheck } from "lucide-react";
import CandidateRegistrationForm from "@/components/CandidateRegistrationForm";
import { ImageReveal } from "@/components/motion/Reveal";
import { COMPANY_INFO } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Join Our Healthcare Talent Network",
  description:
    "Register your clinical profile and CV once. Our recruiters match you with travel, contract and permanent healthcare roles that fit your specialty, license and preferences.",
};

const BENEFITS = [
  { icon: FileCheck2, text: "Register once. There's no need to re-enter your details for every role." },
  { icon: Search, text: "Recruiters search the network first when a new position opens." },
  { icon: ShieldCheck, text: "Your CV and license details are visible only to our recruitment team." },
];

export default function JoinPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-14">
        <aside className="lg:sticky lg:top-28 lg:col-span-4">
          <p className="eyebrow rise">Talent network</p>
          <h1
            className="rise mt-4 font-display text-title font-medium text-ink sm:text-[2.5rem] sm:leading-[1.1]"
            style={{ "--delay": "0.08s" } as React.CSSProperties}
          >
            Let the right role <span className="em">find</span> you.
          </h1>
          <p className="rise mt-4 leading-relaxed text-ink-2" style={{ "--delay": "0.16s" } as React.CSSProperties}>
            Tell us about your experience, license and preferences. It takes about five minutes.
          </p>
          <div className="mt-8 overflow-hidden rounded-[1.75rem] border border-line bg-surface">
            <div className="relative hidden aspect-[4/3] overflow-hidden bg-surface-2 lg:block">
              <ImageReveal className="absolute inset-0" delay={0.2}>
                <Image
                  src="/images/clinician-desk.jpg"
                  alt="Clinician in a white coat with a stethoscope at her desk"
                  fill
                  sizes="400px"
                  className="object-cover object-[50%_25%]"
                />
              </ImageReveal>
            </div>
            <ul className="space-y-4 p-6 text-sm text-ink-2">
              {BENEFITS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-ink" aria-hidden />
                  {text}
                </li>
              ))}
              <li>
                <a href={COMPANY_INFO.phoneHref} className="flex gap-3 font-semibold text-ink hover:text-brand-ink">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand-ink" aria-hidden />
                  Questions? Call {COMPANY_INFO.phone}
                </a>
              </li>
            </ul>
          </div>
        </aside>
        <div className="min-w-0 lg:col-span-8">
          <CandidateRegistrationForm />
        </div>
      </div>
    </div>
  );
}
