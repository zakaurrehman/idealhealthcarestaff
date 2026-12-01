import type { Metadata } from "next";
import { getAdminSession } from "@/app/actions/admin";
import { getAllJobsAdmin, getApplications, getFacilityInquiries, getDataLayerStatus, getStaffUsers } from "@/lib/db";
import AdminDashboardClient from "./AdminDashboardClient";
import AdminLoginForm from "./AdminLoginForm";
import { toPublicStaff } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Staffing Operations & Admin Portal | Ideal Healthcare Staffing",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getAdminSession();

  if (!session) {
    return <AdminLoginForm />;
  }

  const all = session.role === "super_admin";
  const may = {
    jobs: all || session.permissions.jobs.view,
    applications: all || session.permissions.applications.view,
    facilities: all || session.permissions.facilities.view,
  };

  const [jobs, applications, inquiries, dataLayerStatus, staffUsers] = await Promise.all([
    may.jobs ? getAllJobsAdmin() : [],
    may.applications ? getApplications() : [],
    may.facilities ? getFacilityInquiries() : [],
    getDataLayerStatus(),
    session.role === "super_admin" ? getStaffUsers().then((s) => s.map(toPublicStaff)) : Promise.resolve([]),
  ]);

  return (
    <AdminDashboardClient
      session={session}
      initialJobs={jobs}
      initialApplications={applications}
      initialInquiries={inquiries}
      initialStaffUsers={staffUsers}
      dataLayerStatus={dataLayerStatus}
    />
  );
}
