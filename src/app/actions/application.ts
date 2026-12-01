"use server";

import { submitApplication } from "@/lib/db";
import { linkApplicationToCandidate, saveCandidateFromWebsite, storeResume } from "@/lib/talent";
import { sendNotificationEmail } from "@/lib/email";

export interface ApplicationSubmitResult {
  success: boolean;
  message?: string;
  applicationId?: string;
  error?: string;
  isPersisted?: boolean;
}

export async function handleApplicationSubmit(
  formData: FormData
): Promise<ApplicationSubmitResult> {
  try {
    const jobId = (formData.get("jobId") as string) || "";
    const jobTitle = (formData.get("jobTitle") as string) || "General Application";
    const fullName = (formData.get("fullName") as string)?.trim();
    const email = (formData.get("email") as string)?.trim().toLowerCase();
    const phone = (formData.get("phone") as string)?.trim();
    const specialty = (formData.get("specialty") as string)?.trim();
    const yearsOfExperience = (formData.get("yearsOfExperience") as string)?.trim();
    const primaryLicenseState = (formData.get("primaryLicenseState") as string)?.trim();
    const coverNote = (formData.get("coverNote") as string)?.trim() || "";
    const consent = formData.get("consent");

    // Server-side validations
    if (!fullName || fullName.length < 2) {
      return { success: false, error: "Please enter your full legal name." };
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, error: "Please provide a valid email address." };
    }
    if (!phone || phone.length < 10) {
      return { success: false, error: "Please enter a valid telephone number." };
    }
    if (!specialty) {
      return { success: false, error: "Please select your primary clinical specialty." };
    }
    if (!yearsOfExperience) {
      return { success: false, error: "Please specify your years of clinical experience." };
    }
    if (!consent) {
      return { success: false, error: "You must acknowledge and agree to the applicant privacy terms." };
    }

    const resumeFile = formData.get("resume") as File | null;
    let resumeUrl = "";
    let resumeFilename = "";

    if (resumeFile && resumeFile.size > 0) {
      const stored = await storeResume(resumeFile, "resumes");
      if (stored.error) return { success: false, error: stored.error };
      resumeUrl = stored.path ?? "";
      resumeFilename = stored.filename ?? "";
    }

    // Persist to database
    const savedApp = await submitApplication({
      jobId,
      jobTitle,
      fullName,
      email,
      phone,
      specialty,
      yearsOfExperience,
      primaryLicenseState: primaryLicenseState || undefined,
      resumeUrl: resumeUrl || undefined,
      resumeFilename: resumeFilename || undefined,
      coverNote: coverNote || undefined,
      consentGiven: true,
    });

    // Add the applicant to the talent pool. The application itself is already saved,
    // so a problem here must not turn it into an error for the applicant.
    try {
      const { candidate } = await saveCandidateFromWebsite(
        {
          fullName,
          email,
          phone,
          specialty,
          yearsExperience: Number(yearsOfExperience.match(/\d+/)?.[0] ?? 0),
          licenseState: primaryLicenseState || undefined,
          resumePath: resumeUrl || undefined,
          resumeFilename: resumeUrl ? resumeFilename : undefined,
        },
        { source: "application", body: `Applied for ${jobTitle}`, meta: { applicationId: savedApp.id } }
      );
      if (savedApp.isPersisted) await linkApplicationToCandidate(savedApp.id, candidate.id);
    } catch (e) {
      console.error("Could not add applicant to the talent pool:", e);
    }

    // Send notification email (dispatches via provider if configured, logs in dev/staging)
    await sendNotificationEmail({
      to: process.env.ADMIN_NOTIFICATION_EMAIL || "leads@idealhealthcarestaffing.com",
      subject: `New Candidate Application: ${fullName} (${specialty})`,
      html: `<h2>New Candidate Application Received</h2>
<p><strong>Position:</strong> ${jobTitle}</p>
<p><strong>Candidate:</strong> ${fullName}</p>
<p><strong>Email:</strong> ${email} | <strong>Phone:</strong> ${phone}</p>
<p><strong>Specialty:</strong> ${specialty} | <strong>Experience:</strong> ${yearsOfExperience}</p>
<p><strong>License State:</strong> ${primaryLicenseState || "N/A"}</p>
<p><strong>Resume File:</strong> ${resumeFilename || "None uploaded"}</p>
<p><strong>Cover Note:</strong> ${coverNote || "None"}</p>
<p><strong>Application ID:</strong> ${savedApp.id}</p>`,
    });

    return {
      success: true,
      applicationId: savedApp.id,
      isPersisted: Boolean(savedApp.isPersisted),
      message: "Application submitted successfully. A healthcare recruitment specialist will review your credentials promptly.",
    };
  } catch (err: any) {
    console.error("Application submission server error:", err);
    return {
      success: false,
      error: "An unexpected error occurred while processing your application. Please try again or contact our clinical team directly.",
    };
  }
}
