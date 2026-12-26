'use server';
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { loginCustomer } from './session-actions';
import { createClient } from '@/lib/supabase/server';
export async function loginForCheckout(input:unknown){
  const result=await loginCustomer(input);
  if(!result.ok)return {...result,userId:null,email:null};
  try{const db=await createClient();const {data,error}=await getCustomerUser(db);const user=!error&&data.user?.email_confirmed_at?data.user:null;return {...result,userId:user?.id??null,email:user?.email??null};}
  catch{return {...result,userId:null,email:null};}
}
