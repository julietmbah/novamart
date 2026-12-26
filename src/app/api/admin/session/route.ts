import { NextResponse } from 'next/server';
import { getAdminAccess } from '@/lib/admin/auth/server';
const headers={'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie'};
export async function GET(){try{const result=await getAdminAccess();if(result.status==='anonymous')return NextResponse.json({message:'Please sign in.'},{status:401,headers});if(result.status==='mfa_required')return NextResponse.json({message:'Complete your security verification.'},{status:403,headers});if(result.status==='denied')return NextResponse.json({message:'Access denied.'},{status:403,headers});return NextResponse.json({role:result.access.role,permissions:result.access.permissions},{headers});}catch{return NextResponse.json({message:'Unable to check access.'},{status:503,headers});}}
