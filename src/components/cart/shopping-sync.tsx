"use client";
import { useEffect } from "react";
import { startShoppingSync } from "@/lib/cart/store";
export default function ShoppingSync(){useEffect(()=>startShoppingSync(),[]);return null;}
