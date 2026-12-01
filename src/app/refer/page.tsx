import type { Metadata } from "next";
import Image from "next/image";
import { Gift, MessageCircle, UserPlus } from "lucide-react";
import ReferralForm from "@/components/ReferralForm";
import { ImageReveal } from "@/components/motion/Reveal";

export const metadata: Metadata = {
  title: "Refer a Healthcare Professional",
  description:
    "Know a great nurse or allied health professional? Refer them to Ideal Healthcare Staffing and our recruiters will reach out about roles that fit.",
};

const STEPS = [
  { icon: UserPlus, title: "Send their details", text: "Add a CV if you have one. Please ask them first." },
  { icon: MessageCircle, title: "We get in touch", text: "A recruiter contacts them about roles that fit." },
  { icon: Gift, title: "Successful placement", text: "Ask your recruiter about current referral rewards and terms." },
];

export default function ReferPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-14">
        <aside className="lg:sticky lg:top-28 lg:col-span-4">
          <p className="eyebrow rise">Referrals</p>
          <h1
            className="rise mt-4 font-display text-title font-medium text-ink sm:text-[2.5rem] sm:leading-[1.1]"
            style={{ "--delay": "0.08s" } as React.CSSProperties}
          >
            Refer a healthcare <span className="em">professional</span>
          </h1>
          <p className="rise mt-4 leading-relaxed text-ink-2" style={{ "--delay": "0.16s" } as React.CSSProperties}>
            Great clinicians know great clinicians. Introduce a nurse or allied health professional to our team.
          </p>
          <div className="mt-8 overflow-hidden rounded-[1.75rem] border border-line bg-surface">
            <div className="relative hidden aspect-[4/3] overflow-hidden bg-surface-2 lg:block">
              <ImageReveal className="absolute inset-0" delay={0.2}>
                <Image
                  src="/images/recruiter-call.jpg"
                  alt="Smiling recruiter on a phone call at her desk"
                  fill
                  sizes="400px"
                  className="object-cover object-[50%_30%]"
                />
              </ImageReveal>
            </div>
            <ol className="space-y-5 p-6">
              {STEPS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="text-sm">
                    <span className="block font-semibold text-ink">{title}</span>
                    <span className="text-ink-3">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
        <div className="min-w-0 lg:col-span-8">
          <ReferralForm />
        </div>
      </div>
    </div>
  );
}
