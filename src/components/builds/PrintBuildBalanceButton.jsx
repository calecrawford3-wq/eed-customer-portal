import React, {useMemo,useRef} from "react";
import {Printer} from "lucide-react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {usePublicCompanyLogo} from "@/hooks/useCompanyLogo";
import {readSavedBuildBalance} from "@/lib/engineBalanceLayout";
import {printCustomerDocument} from "@/lib/printCustomerDocument";
import CustomerBalanceReport,{customerBalancePrintStyle} from "./CustomerBalanceReport";

export default function PrintBuildBalanceButton({serialized,reference,size="default",pending=false}){
  const saved=useMemo(()=>readSavedBuildBalance(serialized),[serialized]);
  const {logoUrl}=usePublicCompanyLogo();
  const ref=useRef(null);
  const printed=new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric"}).format(new Date());
  return <>
    <Button type="button" variant="outline" size={size} disabled={!saved||pending} title={!saved?"Save an engine balance layout first":pending?"Wait for the selected layout to save":undefined}
      onClick={()=>{if(!printCustomerDocument(ref.current,"Elite Engine Development - Engine Balance Report",customerBalancePrintStyle))toast.error("Allow pop-ups to print the balance report.");}}>
      <Printer className="w-4 h-4 mr-2"/>Print Balance Report
    </Button>
    {saved&&<div hidden><div ref={ref}><CustomerBalanceReport plan={saved.plan} data={saved.data} logoUrl={logoUrl} reference={reference} printed={printed}/></div></div>}
  </>;
}
