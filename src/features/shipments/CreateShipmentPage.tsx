import {LoadingState} from '@/components/ui/LoadingState';
import {useCallback, useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {isStorageModuleEnabled} from '@/config/features';
import * as clientsService from '@/features/clients/clientsService';
import {
  listBranches,
  listGovernorates,
  listMovementTypes,
  listOperationalRefs,
  listRegions,
  listShipmentTypes,
  listShippingServices,
} from '@/features/definitions/definitionsService';
import {getClientPrepaidWalletBalance} from '@/features/clients/clientPortalService';
import {calculateShipmentPrice} from '@/features/pricing/pricingService';
import {createShipment} from '@/features/shipments/shipmentsService';
import {
  attachShipmentStorageLines,
  listStorageProducts,
} from '@/features/storage/storageService';
import type {StorageProductRecord} from '@/types/storage';
import {WaybillPrintModal} from '@/features/reports/WaybillPrintModal';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {translateUi, useLocale} from '@/lib/i18n';
import type {
  BranchRecord,
  GovernorateRecord,
  MovementTypeRecord,
  PaymentTermRecord,
  RegionRecord,
  ShipmentTypeRecord,
  ShippingServiceRecord,
} from '@/types/definitions';
import type {ClientAddressRecord, ClientRecord, PriceCalculationBreakdown, PriceMode} from '@/types/pricing';
import {PAYMENT_TERM_LABELS, type CreateShipmentInput, type CreateShipmentResult, type PaymentTermCode} from '@/types/shipments';
import type {PrintableWaybillItem} from '@/types/reports';
import {ArrowRight, Calculator, CheckCircle2, Copy, PackageCheck, PackagePlus, Plus, Printer, Save, Trash2, X} from 'lucide-react';

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `shp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const MISSING_PRICING_ROUTE_ERROR =
  'لم يتم العثور على قاعدة تسعير مطابقة للخدمة ومسار الالتقاط والتسليم المحدد.';

function friendlyPricingError(message: string, locale: 'ar' | 'en'): string {
  return message.includes(MISSING_PRICING_ROUTE_ERROR)
    ? translateUi(MISSING_PRICING_ROUTE_ERROR, locale)
    : message;
}

function isMissingPricingRouteError(error: unknown): boolean {
  return error instanceof Error && error.message.includes(MISSING_PRICING_ROUTE_ERROR);
}

export function CreateShipmentPage() {
  const {tenant, boundClientId, can, isAdmin} = useTenantWorkspace();
  const navigate = useNavigate();
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;
  const locale = useLocale();
  const t = (text: string) => translateUi(text, locale);

  // Reference data
  const [clients, setClients] = useState<readonly ClientRecord[]>([]);
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [governorates, setGovernorates] = useState<readonly GovernorateRecord[]>([]);
  const [regions, setRegions] = useState<readonly RegionRecord[]>([]);
  const [movementTypes, setMovementTypes] = useState<readonly MovementTypeRecord[]>([]);
  const [shipmentTypes, setShipmentTypes] = useState<readonly ShipmentTypeRecord[]>([]);
  const [services, setServices] = useState<readonly ShippingServiceRecord[]>([]);
  const [paymentTerms, setPaymentTerms] = useState<readonly PaymentTermRecord[]>([]);
  const [loadingRefs, setLoadingRefs] = useState(true);
  const [referencesError, setReferencesError] = useState<string | null>(null);

  // Section 1: Shipment Details
  const [originBranchId, setOriginBranchId] = useState('');
  const [movementTypeId, setMovementTypeId] = useState('');
  const [shipmentTypeId, setShipmentTypeId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [packageDescription, setPackageDescription] = useState('');
  const [actualWeightKg, setActualWeightKg] = useState('1');
  const [lengthCm, setLengthCm] = useState('0');
  const [widthCm, setWidthCm] = useState('0');
  const [heightCm, setHeightCm] = useState('0');
  const [piecesCount, setPiecesCount] = useState('1');
  const [paymentTermId, setPaymentTermId] = useState('');
  const [prepaidBalanceAmount, setPrepaidBalanceAmount] = useState('0');
  const [priceMode, setPriceMode] = useState<PriceMode>('shipping_excluded');
  const [externalReference, setExternalReference] = useState('');
  const [allowPackageOpening, setAllowPackageOpening] = useState(false);
  const [pickupDate, setPickupDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [exchangeItemDescription, setExchangeItemDescription] = useState('');

  // Optional admin override (ADR-010)
  const [overrideTotalFee, setOverrideTotalFee] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  // Section 2: Sender
  const [clientId, setClientId] = useState(boundClientId ?? '');
  const [storageProducts, setStorageProducts] = useState<readonly StorageProductRecord[]>([]);
  const [storageLines, setStorageLines] = useState<
    readonly {readonly product: StorageProductRecord; readonly quantity: number}[]
  >([]);
  const [storagePickerOpen, setStoragePickerOpen] = useState(false);
  const [storagePickerQty, setStoragePickerQty] = useState<Record<string, string>>({});
  const [storageError, setStorageError] = useState<string | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<readonly ClientAddressRecord[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderGovId, setSenderGovId] = useState('');
  const [senderRegionId, setSenderRegionId] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [senderMobile, setSenderMobile] = useState('');
  const [senderAddress, setSenderAddress] = useState('');

  // Section 3: Recipient
  const [recipientName, setRecipientName] = useState('');
  const [recipientGovId, setRecipientGovId] = useState('');
  const [recipientRegionId, setRecipientRegionId] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientMobile, setRecipientMobile] = useState('');
  const [recipientAddress, setRecipientAddress] = useState('');

  // Live Pricing Preview & Submit State
  const [pricingBreakdown, setPricingBreakdown] = useState<PriceCalculationBreakdown | null>(null);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [calculatingPrice, setCalculatingPrice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotencyKey] = useState<string>(() => newIdempotencyKey());
  const [prepaidWalletBalance, setPrepaidWalletBalance] = useState(0);
  const serviceWasManuallySelected = useRef(false);

  useEffect(() => {
    let active = true;
    if (!clientId) {
      setPrepaidWalletBalance(0);
      return;
    }
    getClientPrepaidWalletBalance(tenant.id, clientId)
      .then((wallet) => {
        if (active) setPrepaidWalletBalance(Number(wallet.available_balance ?? 0));
      })
      .catch(() => {
        if (active) setPrepaidWalletBalance(0);
      });
    return () => {
      active = false;
    };
  }, [tenant.id, clientId]);

  const applyClientDefaults = useCallback(
    (selected: ClientRecord, fallbackBranchId: string) => {
      setClientId(selected.id);
      setSenderName(selected.name);
      setSenderGovId(selected.governorate_id);
      setSenderRegionId(selected.region_id);
      setSenderPhone(selected.phone ?? '');
      setSenderMobile(selected.mobile ?? '');
      setSenderAddress(selected.address_line ?? '');
      setOriginBranchId(selected.branch_id ?? fallbackBranchId);
      setPriceMode(selected.default_price_mode);
      setAllowPackageOpening(selected.allow_package_opening);
      if (selected.default_payment_term_id) setPaymentTermId(selected.default_payment_term_id);
      if (selected.default_shipment_type_id) setShipmentTypeId(selected.default_shipment_type_id);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    setLoadingRefs(true);
    setReferencesError(null);
    Promise.all([
      clientsService.listClients(tenant.id),
      listBranches(tenant.id),
      listGovernorates(tenant.id),
      listRegions(tenant.id),
      listMovementTypes(tenant.id),
      listShipmentTypes(tenant.id),
      listShippingServices(tenant.id),
      listOperationalRefs(tenant.id),
    ])
      .then(([cl, br, gov, reg, mov, shpTypes, srv, opRefs]) => {
        if (!active) return;
        const activeClients = cl.filter((c) => c.is_active);
        const activeBranches = br.filter((b) => b.is_active);
        const activeGovs = gov.filter((g) => g.is_active);
        const activeRegs = reg.filter((r) => r.is_active);
        const activeServices = srv.filter((s) => s.is_active);
        const activeTerms = opRefs.paymentTerms.filter((t) => t.is_active);
        const activeTypes = shpTypes.filter((t) => t.is_active);
        const activeMovs = mov.filter((m) => m.is_active);

        setClients(activeClients);
        setBranches(activeBranches);
        setGovernorates(activeGovs);
        setRegions(activeRegs);
        setMovementTypes(activeMovs);
        setShipmentTypes(activeTypes);
        setServices(activeServices);
        setPaymentTerms(activeTerms);

        const defaultBranchId = activeBranches.find((b) => b.is_main)?.id ?? activeBranches[0]?.id ?? '';
        setOriginBranchId((curr) => curr || defaultBranchId);

        const defaultMov = activeMovs.find((m) => m.code === 'MOV-001') ?? activeMovs[0];
        if (defaultMov) setMovementTypeId((curr) => curr || defaultMov.id);

        const defaultType = activeTypes.find((t) => t.code === 'FDP') ?? activeTypes[0];
        if (defaultType) setShipmentTypeId((curr) => curr || defaultType.id);

        const defaultService = activeServices[0];
        if (defaultService) setServiceId((curr) => curr || defaultService.id);

        const defaultTerm = activeTerms.find((t) => t.code === 'COD') ?? activeTerms[0];
        if (defaultTerm) setPaymentTermId((curr) => curr || defaultTerm.id);

        if (activeGovs[0]) {
          setRecipientGovId((curr) => curr || activeGovs[0].id);
          const firstReg = activeRegs.find((r) => r.governorate_id === activeGovs[0].id);
          if (firstReg) setRecipientRegionId((curr) => curr || firstReg.id);
        }

        const targetClient = boundClientId
          ? activeClients.find((c) => c.id === boundClientId)
          : activeClients[0];
        if (targetClient) {
          applyClientDefaults(targetClient, defaultBranchId);
        } else if (activeGovs[0]) {
          setSenderGovId(activeGovs[0].id);
          const firstSenderReg = activeRegs.find((r) => r.governorate_id === activeGovs[0].id);
          if (firstSenderReg) setSenderRegionId(firstSenderReg.id);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setReferencesError(
            err instanceof Error ? err.message : 'تعذر تحميل بيانات العملاء والفروع والتسعير.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingRefs(false);
      });

    return () => {
      active = false;
    };
  }, [tenant.id, boundClientId, applyClientDefaults]);

  useEffect(() => {
    if (!clientId || typeof clientsService.listClientAddresses !== 'function') {
      setSavedAddresses([]);
      setSelectedAddressId('');
      return;
    }
    let active = true;
    clientsService
      .listClientAddresses(tenant.id, clientId)
      .then((rows) => {
        if (active) {
          setSavedAddresses(rows);
          setSelectedAddressId('');
        }
      })
      .catch(() => {
        if (active) setSavedAddresses([]);
      });
    return () => {
      active = false;
    };
  }, [tenant.id, clientId]);

  const selectedPaymentTerm = useMemo(
    () => paymentTerms.find((t) => t.id === paymentTermId),
    [paymentTerms, paymentTermId],
  );
  const paymentTermCode = (selectedPaymentTerm?.code ?? 'COD') as PaymentTermCode;
  const showBalanceField = paymentTermCode === 'COD';

  const selectedShipmentType = useMemo(
    () => shipmentTypes.find((t) => t.id === shipmentTypeId),
    [shipmentTypes, shipmentTypeId],
  );
  const isPtpOrder = selectedShipmentType?.code === 'PTP';
  const isPdpOrder = selectedShipmentType?.code === 'PDP';

  const senderRegions = useMemo(
    () => regions.filter((r) => r.governorate_id === senderGovId),
    [regions, senderGovId],
  );
  const recipientRegions = useMemo(
    () => regions.filter((r) => r.governorate_id === recipientGovId),
    [regions, recipientGovId],
  );

  // Live server-side price preview whenever pricing inputs change
  useEffect(() => {
    let cancelled = false;
    if (
      loadingRefs ||
      !clientId ||
      !serviceId ||
      !senderGovId ||
      !senderRegionId ||
      !recipientGovId ||
      !recipientRegionId ||
      !recipientName.trim() ||
      !recipientMobile.trim()
    ) {
      setPricingBreakdown(null);
      setPricingError(null);
      setCalculatingPrice(false);
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(() => {
      setCalculatingPrice(true);
      setPricingError(null);

      const enteredForEngine = paymentTermCode === 'COD' ? Math.max(0, Number(prepaidBalanceAmount) || 0) : 0;
      const overrideVal = overrideTotalFee.trim() !== '' ? Number(overrideTotalFee) : null;

      const calculateForService = (candidateServiceId: string) =>
        calculateShipmentPrice({
          tenantId: tenant.id,
          clientId,
          serviceId: candidateServiceId,
          pickupGovernorateId: senderGovId,
          pickupRegionId: senderRegionId || null,
          deliveryGovernorateId: recipientGovId,
          deliveryRegionId: recipientRegionId || null,
          actualWeightKg: Math.max(0, Number(actualWeightKg) || 0),
          lengthCm: Math.max(0, Number(lengthCm) || 0),
          widthCm: Math.max(0, Number(widthCm) || 0),
          heightCm: Math.max(0, Number(heightCm) || 0),
          enteredAmount: enteredForEngine,
          priceMode,
          overrideTotalFee: overrideVal,
          overrideReason: overrideVal !== null ? overrideReason : null,
          persistSnapshot: false,
        });

      const calculateWithAvailableService = async () => {
        try {
          return {serviceId, breakdown: await calculateForService(serviceId)};
        } catch (error) {
          if (serviceWasManuallySelected.current || !isMissingPricingRouteError(error)) {
            throw error;
          }

          for (const candidate of services) {
            if (candidate.id === serviceId) continue;
            try {
              return {
                serviceId: candidate.id,
                breakdown: await calculateForService(candidate.id),
              };
            } catch (candidateError) {
              if (!isMissingPricingRouteError(candidateError)) throw candidateError;
            }
          }

          throw error;
        }
      };

      void calculateWithAvailableService()
        .then(({serviceId: pricedServiceId, breakdown}) => {
          if (!cancelled) {
            if (pricedServiceId !== serviceId) setServiceId(pricedServiceId);
            setPricingBreakdown(breakdown);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setPricingBreakdown(null);
            setPricingError(err instanceof Error ? err.message : 'تعذر احتساب سعر المسار الحالي.');
          }
        })
        .finally(() => {
          if (!cancelled) setCalculatingPrice(false);
        });
    }, 200);
    setPricingBreakdown(null);
    setPricingError(null);
    setCalculatingPrice(true);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    loadingRefs,
    tenant.id,
    clientId,
    services,
    serviceId,
    senderGovId,
    senderRegionId,
    recipientGovId,
    recipientRegionId,
    recipientName,
    recipientMobile,
    actualWeightKg,
    lengthCm,
    widthCm,
    heightCm,
    prepaidBalanceAmount,
    priceMode,
    paymentTermCode,
    overrideTotalFee,
    overrideReason,
  ]);

  // Effective ADR-013 display summary derived cleanly from server breakdown + selected payment term
  const effectiveSummary = useMemo(() => {
    if (!pricingBreakdown) return null;
    const fee = Number(pricingBreakdown.total_shipping_fee);
    if (paymentTermCode === 'COD') {
      return {
        collect: Number(pricingBreakdown.recipient_collect_amount),
        payout: Number(pricingBreakdown.client_net_payout),
        note: 'عهدة نقدية على المندوب عند التحصيل + استحقاق صافي للتاجر.',
      };
    }
    if (paymentTermCode === 'PREPAID') {
      return {
        collect: 0,
        payout: 0,
        note: 'تُخصم رسوم الشحن من الرصيد المدفوع مسبقًا دون تحصيل من المستلم.',
      };
    }
    if (paymentTermCode === 'POSTPAID') {
      return {
        collect: 0,
        payout: Number((0 - fee).toFixed(2)),
        note: 'تُقيّد رسوم الشحن ذمةً آجلة على حساب تسوية العميل دون تحصيل من المستلم.',
      };
    }
    return {
      collect: 0,
      payout: 0,
      note: 'سداد نقدي فوري لرسوم الشحن عند الإنشاء بالفرع دون تحصيل من المستلم.',
    };
  }, [pricingBreakdown, paymentTermCode]);

  const [pendingPayload, setPendingPayload] = useState<CreateShipmentInput | null>(null);
  const [createdResult, setCreatedResult] = useState<CreateShipmentResult | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const printItem = useMemo<PrintableWaybillItem | null>(() => {
    if (!createdResult) return null;
    return {
      id: createdResult.shipment_id,
      shipment_number: createdResult.shipment_number,
      barcode_token: createdResult.barcode_token,
      pickup_date: pickupDate,
      sender_name: senderName.trim() || clients.find((c) => c.id === clientId)?.name || '',
      sender_mobile: senderMobile.trim() || null,
      sender_geo_label: `${governorates.find((g) => g.id === senderGovId)?.name ?? ''}${senderRegionId ? ` · ${regions.find((r) => r.id === senderRegionId)?.name ?? ''}` : ''}` || null,
      client_name: clients.find((c) => c.id === clientId)?.name ?? '',
      recipient_name: recipientName.trim(),
      recipient_mobile: recipientMobile.trim(),
      recipient_address: recipientAddress.trim(),
      destination_gov_name: governorates.find((g) => g.id === recipientGovId)?.name ?? '',
      destination_reg_name: regions.find((r) => r.id === recipientRegionId)?.name ?? '',
      service_name: services.find((s) => s.id === serviceId)?.name ?? '',
      shipment_type_code: shipmentTypes.find((s) => s.id === shipmentTypeId)?.code ?? '',
      payment_term_code: paymentTermCode,
      chargeable_weight_kg: Number(pricingBreakdown?.chargeable_weight_kg ?? actualWeightKg) || 0,
      pieces_count: Math.max(1, Math.trunc(Number(piecesCount) || 1)),
      recipient_collect_amount: Number(pricingBreakdown?.recipient_collect_amount ?? 0),
      total_shipping_fee: Number(pricingBreakdown?.total_shipping_fee ?? 0),
      allow_package_opening: allowPackageOpening,
      package_description: packageDescription.trim() || null,
      notes: notes.trim() || null,
      external_reference: externalReference.trim() || null,
    };
  }, [
    createdResult,
    pickupDate,
    senderName,
    clients,
    clientId,
    recipientName,
    recipientMobile,
    recipientAddress,
    governorates,
    recipientGovId,
    regions,
    recipientRegionId,
    services,
    serviceId,
    shipmentTypes,
    shipmentTypeId,
    paymentTermCode,
    pricingBreakdown,
    actualWeightKg,
    piecesCount,
    allowPackageOpening,
    packageDescription,
    externalReference,
  ]);

  const selectedClientStorage = Boolean(
    isStorageModuleEnabled && clients.find((c) => c.id === clientId)?.storage_enabled,
  );

  useEffect(() => {
    let active = true;
    if (!isStorageModuleEnabled || !clientId || !selectedClientStorage) {
      setStorageProducts([]);
      setStorageLines([]);
      return undefined;
    }
    void listStorageProducts(tenant.id, clientId, originBranchId || null)
      .then((rows) => {
        if (active) setStorageProducts(rows.filter((product) => product.is_active));
      })
      .catch(() => {
        if (active) setStorageProducts([]);
      });
    return () => {
      active = false;
    };
  }, [tenant.id, clientId, originBranchId, selectedClientStorage]);

  useEffect(() => {
    if (storageLines.length === 0) return;
    const totalQty = storageLines.reduce((sum, line) => sum + line.quantity, 0);
    const totalWeight = storageLines.reduce((sum, line) => sum + line.product.weight_kg * line.quantity, 0);
    setPiecesCount(String(Math.max(1, Math.ceil(totalQty))));
    if (totalWeight > 0) setActualWeightKg(totalWeight.toFixed(2));
    setPackageDescription(storageLines.map((line) => `${line.product.name} × ${line.quantity}`).join('، '));
  }, [storageLines]);

  const storageTotalValue = useMemo(
    () => storageLines.reduce((total, line) => total + line.product.price * line.quantity, 0),
    [storageLines],
  );

  const handleAddStorageLines = () => {
    setStorageError(null);
    const picked = storageProducts
      .map((product) => ({product, quantity: Number(storagePickerQty[product.id] ?? '0')}))
      .filter((line) => line.quantity > 0);
    if (picked.length === 0) {
      setStorageError('اكتب كمية لمنتج واحد على الأقل.');
      return;
    }
    for (const line of picked) {
      const already = storageLines.find((row) => row.product.id === line.product.id)?.quantity ?? 0;
      const available = line.product.branch_quantity ?? line.product.stock_quantity;
      if (line.quantity + already > available) {
        setStorageError(`الكمية المتاحة من ${line.product.name} في هذا الفرع هي ${available}.`);
        return;
      }
    }
    setStorageLines((previous) => {
      const next = [...previous];
      for (const line of picked) {
        const index = next.findIndex((row) => row.product.id === line.product.id);
        if (index >= 0) next[index] = {product: line.product, quantity: next[index].quantity + line.quantity};
        else next.push(line);
      }
      return next;
    });
    const totalWeight = picked.reduce(
      (total, line) => total + line.product.weight_kg * line.quantity,
      storageLines.reduce((total, line) => total + line.product.weight_kg * line.quantity, 0),
    );
    const currentWeight = Number(actualWeightKg);
    if (totalWeight > 0 && (!Number.isFinite(currentWeight) || totalWeight > currentWeight)) {
      setActualWeightKg(totalWeight.toFixed(2));
    }
    setStoragePickerQty({});
    setStoragePickerOpen(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!clientId || !originBranchId || !serviceId || !shipmentTypeId || !paymentTermId) {
      setSubmitError(t('يرجى استكمال بيانات العميل والفرع والخدمة ونوع الطلب ونوع الدفع.'));
      return;
    }

    const hasPricingInputs = Boolean(
      clientId && serviceId && senderGovId && senderRegionId && recipientGovId &&
      recipientRegionId && recipientName.trim() && recipientMobile.trim(),
    );
    if (hasPricingInputs && (calculatingPrice || pricingError || !pricingBreakdown)) {
      setSubmitError(
        pricingError
          ? friendlyPricingError(pricingError, locale)
          : t('انتظر حتى يكتمل احتساب السعر قبل إنشاء الشحنة.'),
      );
      return;
    }

    if (isPtpOrder && exchangeItemDescription.trim().length < 2) {
      setSubmitError(t('يرجى إدخال وصف طرد الاستبدال المرتجع عند اختيار طلب استبدال (PTP).'));
      return;
    }

    if (paymentTermCode === 'PREPAID') {
      const shippingFee = Number(pricingBreakdown?.total_shipping_fee ?? 0);
      if (shippingFee <= 0) {
        setSubmitError(t('تعذر إنشاء شحنة PREPAID برسوم شحن 0.00. راجع إعدادات التسعير والخدمة أولاً.'));
        return;
      }
      if (prepaidWalletBalance + 0.009 < shippingFee) {
        setSubmitError(
          t(
            `الرصيد المتاح بالمحفظة (${prepaidWalletBalance.toFixed(2)} ج.م) لا يكفي لرسوم الشحن (${shippingFee.toFixed(2)} ج.م). أضف إيداعاً مسبقاً من شاشة مالية التاجر أولاً.`,
          ),
        );
        return;
      }
    }

    const payload: CreateShipmentInput = {
        client_id: clientId,
        origin_branch_id: originBranchId,
        movement_type_id: movementTypeId || null,
        shipment_type_id: shipmentTypeId,
        service_id: serviceId,
        payment_term_id: paymentTermId,
        price_mode: priceMode,
        actual_weight_kg: Math.max(0, Number(actualWeightKg) || 1),
        length_cm: Math.max(0, Number(lengthCm) || 0),
        width_cm: Math.max(0, Number(widthCm) || 0),
        height_cm: Math.max(0, Number(heightCm) || 0),
        pieces_count: Math.max(1, Math.trunc(Number(piecesCount) || 1)),
        prepaid_balance_amount: paymentTermCode === 'PREPAID' ? Math.max(0, Number(pricingBreakdown?.total_shipping_fee ?? 0)) : showBalanceField ? Math.max(0, Number(prepaidBalanceAmount) || 0) : 0,
        package_description: packageDescription.trim() || null,
        external_reference: externalReference.trim() || null,
        allow_package_opening: allowPackageOpening,
        notes: notes.trim() || null,
        pickup_date: pickupDate,
        exchange_item_description: isPtpOrder ? exchangeItemDescription.trim() : null,
        sender_name: senderName.trim(),
        sender_governorate_id: senderGovId,
        sender_region_id: senderRegionId,
        sender_phone: senderPhone.trim() || null,
        sender_mobile: senderMobile.trim(),
        sender_address_line: senderAddress.trim(),
        recipient_name: recipientName.trim(),
        recipient_governorate_id: recipientGovId,
        recipient_region_id: recipientRegionId,
        recipient_phone: recipientPhone.trim() || null,
        recipient_mobile: recipientMobile.trim(),
        recipient_address_line: recipientAddress.trim(),
        override_total_fee: overrideTotalFee.trim() !== '' ? Number(overrideTotalFee) : null,
        override_reason: overrideTotalFee.trim() !== '' ? overrideReason.trim() : null,
    };

    setPendingPayload(payload);
  };

  const performCreate = async () => {
    if (!pendingPayload) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await createShipment(tenant.id, idempotencyKey, pendingPayload);
      setPendingPayload(null);
      if (storageLines.length > 0) {
        try {
          await attachShipmentStorageLines(
            tenant.id,
            result.shipment_id,
            storageLines.map((line) => ({productId: line.product.id, quantity: line.quantity})),
          );
        } catch (storageErr) {
          setStorageError(
            storageErr instanceof Error
              ? `تم إنشاء الشحنة، لكن لم تُخصم منتجات المخزن: ${storageErr.message}`
              : 'تم إنشاء الشحنة، لكن لم تُخصم منتجات المخزن.',
          );
        }
      }
      setCreatedResult(result);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'تعذر إنشاء الشحنة.');
      setPendingPayload(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingRefs) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        <LoadingState className="py-4" label={t('جارٍ تحميل بيانات العملاء والفروع وقوائم الأسعار')} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to={`${basePath}/shipments`}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            {t('العودة لقائمة الشحنات')}
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">{t('إنشاء شحنة جديدة')}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {t('أدخل بيانات الشحنة والراسل والمستلم لمراجعة التكلفة قبل الحفظ.')}
          </p>
        </div>
      </div>

      {referencesError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {referencesError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main 3 Form Sections */}
        <div className="space-y-6 lg:col-span-8">
          {/* Section 1: Shipment Details */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">{t('01. تفاصيل الشحنة والتسعير')}</h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">{t('رقم الشحنة')}</label>
                <input
                  type="text"
                  readOnly
                  value={t('يُولّد تلقائيًا عند الحفظ')}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="shp-origin-branch" className="block text-xs font-medium text-slate-700">
                  {t('فرع المنشأ')}
                </label>
                <select
                  id="shp-origin-branch"
                  value={originBranchId}
                  onChange={(e) => setOriginBranchId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="shp-client" className="block text-xs font-medium text-slate-700">
                  {t('العميل المسجل (تعبئة تلقائية لبيانات الراسل)')}
                </label>
                <select
                  id="shp-client"
                  value={clientId}
                  disabled={Boolean(boundClientId)}
                  onChange={(e) => {
                    const selected = clients.find((c) => c.id === e.target.value);
                    if (selected) applyClientDefaults(selected, originBranchId);
                    else setClientId(e.target.value);
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-50"
                >
                  <option value="">{t('اختر العميل...')}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </div>


              {isStorageModuleEnabled && selectedClientStorage ? (
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 sm:col-span-2 lg:col-span-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">سحب منتجات من مخزن العميل (اختياري)</p>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        تُخصم الكميات من مخزن فرع المنشأ وتُعبَّأ بيانات الطرد تلقائيًا. لا تتأثر الأرصدة إلا عند إنشاء الشحنة.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!clientId || !originBranchId}
                      onClick={() => setStoragePickerOpen(true)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" /> اختيار منتجات
                    </button>
                  </div>
                  {storageError ? (
                    <p role="alert" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">{storageError}</p>
                  ) : null}
                  {storageLines.length === 0 ? (
                    <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-[11px] text-slate-500">لم تُضف منتجات بعد.</p>
                  ) : (
                    <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                      <table className="min-w-full text-right text-[11px]">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-2 py-1.5">المنتج</th>
                            <th className="px-2 py-1.5">المتاح</th>
                            <th className="px-2 py-1.5">الكمية</th>
                            <th className="px-2 py-1.5">الوزن</th>
                            <th className="px-2 py-1.5">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {storageLines.map((line) => (
                            <tr key={line.product.id}>
                              <td className="px-2 py-1.5">{line.product.code} — {line.product.name}</td>
                              <td className="px-2 py-1.5 font-mono-tabular">{line.product.stock_quantity}</td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.001"
                                  value={line.quantity}
                                  onChange={(event) => {
                                    const value = Number(event.target.value);
                                    setStorageLines((previous) =>
                                      previous.map((row) =>
                                        row.product.id === line.product.id
                                          ? {...row, quantity: Number.isFinite(value) ? value : 0}
                                          : row,
                                      ),
                                    );
                                  }}
                                  className="w-20"
                                />
                              </td>
                              <td className="px-2 py-1.5 font-mono-tabular">{(line.product.weight_kg * line.quantity).toFixed(2)}</td>
                              <td className="px-2 py-1.5">
                                <button
                                  type="button"
                                  aria-label={`حذف ${line.product.name}`}
                                  onClick={() => setStorageLines((previous) => previous.filter((row) => row.product.id !== line.product.id))}
                                  className="rounded border border-red-200 p-1 text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="border-t border-slate-100 px-2 py-1.5 text-[11px] font-semibold text-slate-700">
                        إجمالي القطع: {storageLines.reduce((sum, line) => sum + line.quantity, 0)} · قيمة المنتجات:{' '}
                        <span className="font-mono-tabular">{storageTotalValue.toFixed(2)} ج.م</span>
                      </p>
                    </div>
                  )}
                </div>
              ) : null}

              <div>
                <label htmlFor="shp-movement-type" className="block text-xs font-medium text-slate-700">
                  {t('نوع الحركة')}
                </label>
                <select
                  id="shp-movement-type"
                  value={movementTypeId}
                  onChange={(e) => setMovementTypeId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {movementTypes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-type" className="block text-xs font-medium text-slate-700">
                  {t('نوع الطلب')}
                </label>
                <select
                  id="shp-type"
                  value={shipmentTypeId}
                  onChange={(e) => setShipmentTypeId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {shipmentTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-service" className="block text-xs font-medium text-slate-700">
                  {t('الخدمة')}
                </label>
                <select
                  id="shp-service"
                  value={serviceId}
                  onChange={(e) => {
                    serviceWasManuallySelected.current = true;
                    setServiceId(e.target.value);
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.estimated_days_min}–{s.estimated_days_max} {t('أيام')})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-pickup-date" className="block text-xs font-medium text-slate-700">
                  {t('تاريخ الالتقاط')}
                </label>
                <input
                  id="shp-pickup-date"
                  type="date"
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="shp-desc" className="block text-xs font-medium text-slate-700">
                  {t('وصف الطرد')}
                </label>
                <input
                  id="shp-desc"
                  type="text"
                  value={packageDescription}
                  onChange={(e) => setPackageDescription(e.target.value)}
                  placeholder={t('مثال: ملابس قطنية - 3 قطع')}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-weight" className="block text-xs font-medium text-slate-700">
                  {t('الوزن الفعلي (كجم)')}
                </label>
                <input
                  id="shp-weight"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={actualWeightKg}
                  onChange={(e) => setActualWeightKg(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-pieces" className="block text-xs font-medium text-slate-700">
                  {t('عدد القطع')}
                </label>
                <input
                  id="shp-pieces"
                  type="number"
                  min="1"
                  step="1"
                  value={piecesCount}
                  onChange={(e) => setPiecesCount(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="shp-len" className="block text-[11px] font-medium text-slate-700">
                    {t('طول (سم)')}
                  </label>
                  <input
                    id="shp-len"
                    type="number"
                    min="0"
                    step="1"
                    value={lengthCm}
                    onChange={(e) => setLengthCm(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="shp-wid" className="block text-[11px] font-medium text-slate-700">
                    {t('عرض (سم)')}
                  </label>
                  <input
                    id="shp-wid"
                    type="number"
                    min="0"
                    step="1"
                    value={widthCm}
                    onChange={(e) => setWidthCm(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="shp-hei" className="block text-[11px] font-medium text-slate-700">
                    {t('ارتفاع (سم)')}
                  </label>
                  <input
                    id="shp-hei"
                    type="number"
                    min="0"
                    step="1"
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 font-mono-tabular text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="shp-payment-term" className="block text-xs font-medium text-slate-700">
                  {t('نوع الدفع')}
                </label>
                <select
                  id="shp-payment-term"
                  value={paymentTermId}
                  onChange={(e) => setPaymentTermId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {paymentTerms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {translateUi(PAYMENT_TERM_LABELS[t.code as PaymentTermCode] ?? t.name, locale)}
                    </option>
                  ))}
                </select>
              </div>

              {showBalanceField && (
                <div>
                  <label htmlFor="shp-balance" className="block text-xs font-medium text-slate-700">
                    {t('قيمة الرصيد / المبلغ (ج.م)')}
                  </label>
                  <input
                    id="shp-balance"
                    type="number"
                    min="0"
                    step="0.01"
                    value={prepaidBalanceAmount}
                    onChange={(e) => setPrepaidBalanceAmount(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                  />
                </div>
              )}

              {paymentTermCode === 'PREPAID' && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <p className="text-[11px] font-semibold text-emerald-900">
                    الرصيد المتاح بالمحفظة: {prepaidWalletBalance.toFixed(2)} ج.م
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-emerald-800">
                    تُخصم رسوم الشحن تلقائياً من الرصيد المسبق عند الحفظ، وتُعاد تلقائياً عند إلغاء الشحنة.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="shp-price-mode" className="block text-xs font-medium text-slate-700">
                  {t('نوع السعر')}
                </label>
                <select
                  id="shp-price-mode"
                  value={priceMode}
                  onChange={(e) => setPriceMode(e.target.value as PriceMode)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="shipping_excluded">{t('غير شامل مصاريف الشحن (يُضاف على المستلم)')}</option>
                  <option value="shipping_included">{t('شامل مصاريف الشحن (يُخصم من الإجمالي للتاجر)')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="shp-ref" className="block text-xs font-medium text-slate-700">
                  {t('الرقم المرجعي')}
                </label>
                <input
                  id="shp-ref"
                  type="text"
                  value={externalReference}
                  onChange={(e) => setExternalReference(e.target.value)}
                  placeholder={t('رقم طلب المتجر أو الفاتورة')}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-open" className="block text-xs font-medium text-slate-700">
                  {t('إمكانية فتح الطرد')}
                </label>
                <select
                  id="shp-open"
                  value={allowPackageOpening ? 'allowed' : 'forbidden'}
                  onChange={(e) => setAllowPackageOpening(e.target.value === 'allowed')}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="forbidden">{t('غير مسموح')}</option>
                  <option value="allowed">{t('مسموح')}</option>
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="shp-notes" className="block text-xs font-medium text-slate-700">
                  {t('ملاحظات الشحنة')}
                </label>
                <textarea
                  id="shp-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {isPtpOrder && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-4">
                <label htmlFor="shp-exchange-desc" className="block text-xs font-semibold text-amber-900">
                  {t('وصف طرد الاستبدال المرتجع (إلزامي لطلبات الاستبدال)')}
                </label>
                <input
                  id="shp-exchange-desc"
                  type="text"
                  required
                  value={exchangeItemDescription}
                  onChange={(e) => setExchangeItemDescription(e.target.value)}
                  placeholder={t('مثال: استلام حذاء مقاس 42 مرتجع من المستلم وتسليمه للراسل')}
                  className="mt-1.5 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            )}

            {isPdpOrder && (
              <p className="mt-3 text-xs text-slate-600">
                {t('طلب التسليم الجزئي: يُعالج عند التنفيذ على الشحنة بتحديد عدد القطع المسلمة والباقي المرتجع.')}
              </p>
            )}

            {can('pricing.override') && (
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="shp-override-fee" className="block text-xs font-medium text-slate-700">
                    {t('تعديل يدوي لإجمالي الشحن (صلاحية إدارية)')}
                  </label>
                  <input
                    id="shp-override-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    value={overrideTotalFee}
                    onChange={(e) => setOverrideTotalFee(e.target.value)}
                    placeholder={t('اتركه فارغًا للتسعير التلقائي')}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="shp-override-reason" className="block text-xs font-medium text-slate-700">
                    {t('سبب التعديل اليدوي للسعر')}
                  </label>
                  <input
                    id="shp-override-reason"
                    type="text"
                    required={overrideTotalFee.trim() !== ''}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder={t('إلزامي عند إدخال سعر يدوي')}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Section 2: Sender Data */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">{t('02. بيانات الراسل')}</h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {savedAddresses.length > 0 && (
                <div className="sm:col-span-2">
                  <label htmlFor="shp-saved-address" className="block text-xs font-medium text-slate-700">
                    {t('اختيار من عناوين الالتقاط المحفوظة')}
                  </label>
                  <select
                    id="shp-saved-address"
                    value={selectedAddressId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedAddressId(val);
                      const found = savedAddresses.find((a) => a.id === val);
                      if (found) {
                        setSenderGovId(found.governorate_id);
                        if (found.region_id) setSenderRegionId(found.region_id);
                        setSenderAddress(found.address_line);
                        if (found.phone) setSenderMobile(found.phone);
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">{t('العنوان الرئيسي المسجل بالملف')}</option>
                    {savedAddresses.map((addr) => (
                      <option key={addr.id} value={addr.id}>
                        {addr.label} — {addr.address_line}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="shp-sender-name" className="block text-xs font-medium text-slate-700">
                  {t('اسم الراسل')}
                </label>
                <input
                  id="shp-sender-name"
                  type="text"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-sender-gov" className="block text-xs font-medium text-slate-700">
                  {t('محافظة / إقليم الراسل')}
                </label>
                <select
                  id="shp-sender-gov"
                  required
                  value={senderGovId}
                  onChange={(e) => {
                    const govId = e.target.value;
                    setSenderGovId(govId);
                    const firstReg = regions.find((r) => r.governorate_id === govId);
                    setSenderRegionId(firstReg?.id ?? '');
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {governorates.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-sender-reg" className="block text-xs font-medium text-slate-700">
                  {t('منطقة الراسل')}
                </label>
                <select
                  id="shp-sender-reg"
                  required
                  value={senderRegionId}
                  onChange={(e) => setSenderRegionId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {senderRegions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-sender-mobile" className="block text-xs font-medium text-slate-700">
                  {t('موبايل الراسل')}
                </label>
                <input
                  id="shp-sender-mobile"
                  type="text"
                  required
                  value={senderMobile}
                  onChange={(e) => setSenderMobile(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-sender-phone" className="block text-xs font-medium text-slate-700">
                  {t('تليفون الراسل (اختياري)')}
                </label>
                <input
                  id="shp-sender-phone"
                  type="text"
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="shp-sender-address" className="block text-xs font-medium text-slate-700">
                  {t('عنوان الراسل بالتفصيل')}
                </label>
                <input
                  id="shp-sender-address"
                  type="text"
                  required
                  value={senderAddress}
                  onChange={(e) => setSenderAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Recipient Data */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">{t('03. بيانات المرسل إليه')}</h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="shp-rec-name" className="block text-xs font-medium text-slate-700">
                  {t('اسم المرسل إليه')}
                </label>
                <input
                  id="shp-rec-name"
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-rec-gov" className="block text-xs font-medium text-slate-700">
                  {t('محافظة / إقليم المرسل إليه')}
                </label>
                <select
                  id="shp-rec-gov"
                  required
                  value={recipientGovId}
                  onChange={(e) => {
                    const govId = e.target.value;
                    setRecipientGovId(govId);
                    const firstReg = regions.find((r) => r.governorate_id === govId);
                    setRecipientRegionId(firstReg?.id ?? '');
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {governorates.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-rec-reg" className="block text-xs font-medium text-slate-700">
                  {t('منطقة المرسل إليه')}
                </label>
                <select
                  id="shp-rec-reg"
                  required
                  value={recipientRegionId}
                  onChange={(e) => setRecipientRegionId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  {recipientRegions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="shp-rec-mobile" className="block text-xs font-medium text-slate-700">
                  {t('موبايل المرسل إليه')}
                </label>
                <input
                  id="shp-rec-mobile"
                  type="text"
                  required
                  value={recipientMobile}
                  onChange={(e) => setRecipientMobile(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div>
                <label htmlFor="shp-rec-phone" className="block text-xs font-medium text-slate-700">
                  {t('تليفون المرسل إليه (اختياري)')}
                </label>
                <input
                  id="shp-rec-phone"
                  type="text"
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="shp-rec-address" className="block text-xs font-medium text-slate-700">
                  {t('عنوان المرسل إليه بالتفصيل')}
                </label>
                <input
                  id="shp-rec-address"
                  type="text"
                  required
                  value={recipientAddress}
                  onChange={(e) => setRecipientAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Authoritative Live Pricing Summary Panel */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="sticky top-6 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-slate-700" />
                <h2 className="text-sm font-semibold text-slate-900">{t('حساب تكلفة الشحنة')}</h2>
              </div>
              {calculatingPrice && <span className="text-[11px] text-slate-500">{t('جاري الاحتساب...')}</span>}
            </div>

            {pricingError && (
              <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {friendlyPricingError(pricingError, locale)}
                {pricingError.includes('لم يتم العثور على قاعدة تسعير مطابقة') && (
                  <p className="mt-2">
                    {isAdmin ? (
                      <Link
                        to={`${basePath}/pricing/price-lists`}
                        className="font-semibold underline underline-offset-2"
                      >
                        {t('الذهاب إلى قوائم أسعار الشحن')}
                      </Link>
                    ) : (
                      t('اطلب من مدير الشركة إضافة قاعدة لهذا المسار في قوائم أسعار الشحن.')
                    )}
                  </p>
                )}
              </div>
            )}

            {pricingBreakdown && effectiveSummary ? (
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <dt>{t('الوزن المفوتر (الحجمي')} {pricingBreakdown.volumetric_weight_kg})</dt>
                  <dd className="font-mono-tabular font-semibold text-slate-900">
                    {pricingBreakdown.chargeable_weight_kg} {t('كجم')}
                  </dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>{t('سعر التوصيل الأساسي')}</dt>
                  <dd className="font-mono-tabular">{Number(pricingBreakdown.base_delivery_fee).toFixed(2)} {t('ج.م')}</dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>{t('سعر الوزن الإضافي')}</dt>
                  <dd className="font-mono-tabular">{Number(pricingBreakdown.extra_weight_fee).toFixed(2)} {t('ج.م')}</dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>{t('عمولة التحصيل')}</dt>
                  <dd className="font-mono-tabular">{Number(pricingBreakdown.collection_fee).toFixed(2)} {t('ج.م')}</dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>{t('الإضافات / الإعفاءات')}</dt>
                  <dd className="font-mono-tabular">
                    +{Number(pricingBreakdown.surcharges_total).toFixed(2)} / -{Number(pricingBreakdown.exemptions_total).toFixed(2)}
                  </dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>{t('الضريبة')} ({pricingBreakdown.tax_rate_percent}%)</dt>
                  <dd className="font-mono-tabular">{Number(pricingBreakdown.tax_amount).toFixed(2)} {t('ج.م')}</dd>
                </div>
                <div className="flex justify-between text-slate-600">
                  <dt>{t('رسوم الإرجاع المتوقعة')}</dt>
                  <dd className="font-mono-tabular">{Number(pricingBreakdown.return_fee).toFixed(2)} {t('ج.م')}</dd>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <div className="flex justify-between text-sm font-bold text-slate-900">
                    <dt>{t('إجمالي مصاريف الشحن')}</dt>
                    <dd className="font-mono-tabular">{Number(pricingBreakdown.total_shipping_fee).toFixed(2)} {t('ج.م')}</dd>
                  </div>
                  <div className="mt-2 flex justify-between text-sm font-bold text-slate-900">
                    <dt>{t('المطلوب تحصيله من المستلم')}</dt>
                    <dd className="font-mono-tabular">{effectiveSummary.collect.toFixed(2)} {t('ج.م')}</dd>
                  </div>
                  <div className="mt-2 flex justify-between text-sm font-semibold text-emerald-700">
                    <dt>{t('صافي مستحق / أثر التاجر')}</dt>
                    <dd className="font-mono-tabular">{effectiveSummary.payout.toFixed(2)} {t('ج.م')}</dd>
                  </div>
                </div>

                <p className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
                  {t(effectiveSummary.note)}
                </p>
              </dl>
            ) : (
              !pricingError && (
                <p className="mt-4 text-xs text-slate-500">
                  {t('اختر العميل والخدمة ومسار الالتقاط والتسليم لعرض تكلفة الشحنة.')}
                </p>
              )
            )}

            {submitError && (
              <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || (Boolean(clientId && serviceId && senderGovId && senderRegionId && recipientGovId && recipientRegionId && recipientName.trim() && recipientMobile.trim()) && (calculatingPrice || Boolean(pricingError) || !pricingBreakdown))}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? (
                t('جاري إصدار البوليصة...')
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {t('إنشاء وحفظ الشحنة')}
                </>
              )}
            </button>

            <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
              <PackageCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{t('يتم حفظ السعر ورمز التتبع تلقائيًا عند إنشاء الشحنة.')}</span>
            </div>
          </div>
        </aside>
      </form>

      {isStorageModuleEnabled && storagePickerOpen ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <div className="my-3 w-full max-w-2xl rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-bold text-slate-900">اختيار منتجات من مخزن العميل</h3>
              <button type="button" onClick={() => setStoragePickerOpen(false)} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            {storageProducts.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">لا توجد منتجات متاحة لهذا العميل في فرع المنشأ.</p>
            ) : (
              <div className="mt-2 max-h-[60vh] overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-right text-[11px]">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-2 py-1.5">الكود</th>
                      <th className="px-2 py-1.5">الاسم</th>
                      <th className="px-2 py-1.5">المتاح بالفرع</th>
                      <th className="px-2 py-1.5">الوزن</th>
                      <th className="px-2 py-1.5">الكمية</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {storageProducts.map((product) => (
                      <tr key={product.id}>
                        <td className="px-2 py-1.5 font-mono-tabular">{product.code}</td>
                        <td className="px-2 py-1.5">{product.name}</td>
                        <td className="px-2 py-1.5 font-mono-tabular">{product.branch_quantity ?? product.stock_quantity}</td>
                        <td className="px-2 py-1.5">{product.weight_kg}</td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            value={storagePickerQty[product.id] ?? ''}
                            onChange={(event) => setStoragePickerQty((previous) => ({...previous, [product.id]: event.target.value}))}
                            className="w-20"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-2">
              <button type="button" onClick={() => setStoragePickerOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="button" onClick={handleAddStorageLines} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">اختيار</button>
            </div>
          </div>
        </div>
      ) : null}

      {pendingPayload && pricingBreakdown ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="تأكيد حفظ الشحنة">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900">تأكيد حفظ الشحنة</h2>
              <button type="button" onClick={() => setPendingPayload(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">راجع قيمة الشحنة قبل التأكيد النهائي.</p>
            <dl className="mt-4 space-y-2 rounded-xl bg-[#F3F6FA] p-3 text-xs">
              <div className="flex justify-between"><dt className="text-slate-600">قيمة الطرد</dt><dd className="font-semibold text-slate-900">{Number(pricingBreakdown.entered_amount ?? 0).toFixed(2)} ج.م</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">سعر التوصيل</dt><dd className="font-semibold text-slate-900">{Number(pricingBreakdown.base_delivery_fee ?? 0).toFixed(2)} ج.م</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">سعر الوزن الإضافي</dt><dd className="font-semibold text-slate-900">{Number(pricingBreakdown.extra_weight_fee ?? 0).toFixed(2)} ج.م</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">عمولة التحصيل</dt><dd className="font-semibold text-slate-900">{Number(pricingBreakdown.collection_fee ?? 0).toFixed(2)} ج.م</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-2"><dt className="font-bold text-slate-900">القيمة الإجمالية</dt><dd className="font-extrabold text-[var(--tenant-brand)]">{Number(pricingBreakdown.total_shipping_fee).toFixed(2)} ج.م</dd></div>
            </dl>
            {submitError ? <p className="mt-2 text-xs font-semibold text-red-600">{submitError}</p> : null}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void performCreate()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {submitting ? 'جارٍ الحفظ...' : <><CheckCircle2 className="h-4 w-4" /> تأكيد</>}
              </button>
              <button type="button" onClick={() => setPendingPayload(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {createdResult ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="تم حفظ الشحنة">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-2xl">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <h2 className="mt-3 text-base font-extrabold text-slate-900">تم حفظ شحنتك بنجاح</h2>
            <p className="mt-1 text-xs text-slate-500">كود الشحنة</p>
            <p className="mt-1 font-mono-tabular text-lg font-extrabold text-[var(--tenant-brand)]">{createdResult.shipment_number}</p>
            <p className="mt-1 text-xs text-slate-600">القيمة الإجمالية: {Number(pricingBreakdown?.total_shipping_fee ?? 0).toFixed(2)} ج.م</p>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => setPrintOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                <Printer className="h-3.5 w-3.5" /> طباعة
              </button>
              <button
                type="button"
                onClick={() => {
                  const link = `${window.location.origin}${basePath}/track?code=${encodeURIComponent(createdResult.tracking_token)}`;
                  void navigator.clipboard?.writeText(link).then(() => setCopiedCode(true)).catch(() => undefined);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" /> {copiedCode ? 'تم النسخ' : 'مشاركة'}
              </button>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => window.location.assign(`${basePath}/shipments/new`)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <PackagePlus className="h-4 w-4" /> شحنة جديدة
              </button>
              <button
                type="button"
                onClick={() => navigate(`${basePath}/shipments/${createdResult.shipment_id}`)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
              >
                إنهاء
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {printOpen && printItem ? (
        <WaybillPrintModal
          open={printOpen}
          tenantId={tenant.id}
          tenantName={tenant.name}
          tenantCode={tenant.code}
          items={[printItem]}
          onClose={() => setPrintOpen(false)}
        />
      ) : null}
    </div>
  );
}
