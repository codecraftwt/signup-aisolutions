import { useState, useEffect, useCallback, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import { offset } from '@floating-ui/react'
import Lottie from 'lottie-react'
import successAnimation from './success-check.json'
import { fetchSalesforceToken, fetchDocumentUploadUrl, submitFundingData, submitToBackupApi } from '../store/apiSlice'
import { uploadFileToS32, dataUrlToBlob } from '../lib/s3Service'
import { waitForSafeScan } from '../lib/malwareService'
import { uploadBinaryToS3 } from '../lib/s3Upload'

const STEP1_REQUIRED = [
  'companyName', 'federalTaxEIN', 'organizationType', 'dateOfIncorporation', 'publiclyTraded',
  'companyAddress', 'businessPhone', 'numberOfLocations', 'companyURL', 'merchantEmail',
  'estimatedAnnualSales', 'estimatedAnnualFinanceVolume', 'averageCostOfProductService',
  'declaredBankruptcy',
]

const STEP2_REQUIRED_P1 = [
  'principal1FirstName', 'principal1LastName', 'principal1DOB', 'principal1SSN',
  'principal1Position', 'ownershipPercent', 'lengthOfOwnership',
  'principal1HomeAddress', 'principalPersonalPhone', 'principal1Email',
]

const STEP2_REQUIRED_P2 = [
  'principal2FirstName', 'principal2LastName', 'principal2DOB', 'principal2SSN',
  'principal2Position', 'ownershipPercent2', 'lengthOfOwnership2',
  'principal2HomeAddress', 'principal2PersonalPhone', 'principal2Email',
]

const STEP3_REQUIRED = [
  'contactName', 'contactTitle', 'contactPhone', 'contactEmail',
]

const STEP4_REQUIRED = [
  'depositoryBankName', 'depositoryBankLocation', 'routingNumber', 'accountNumber',
]

const ORG_TYPES = ['Sole Proprietor', 'Limited Liability Company', 'Corp', 'Partnership']

const LLC_TAX_CLASSIFICATIONS = ['Disregarded Entity', 'C Corporation', 'S Corporation', 'Partnership', 'Other']

const PRINCIPAL_POSITIONS = [
  'Owner', 'President', 'CEO', 'CFO', 'COO', 'Vice President', 'Director',
  'Manager', 'Partner', 'Member', 'Secretary', 'Treasurer', 'Other',
]

const OWNERSHIP_MONTHS = (() => {
  const months = []
  for (let i = 1; i <= 12; i++) months.push(i)
  months.push(18, 24, 30, 36, 42, 48, 54, 60, 72, 84, 96, 108, 120, 180, 240, 300, 360)
  return months
})()

const COUNTRIES = ['United States', 'Canada', 'Other']

export default function FundingSignupWizard() {
  const dispatch = useDispatch()
  const salesforceToken = useSelector((state) => state.funding.salesforceToken)
  const [step, setStep] = useState(1)
  const [form, setForm] = useState({
    companyName: '',
    federalTaxEIN: '',
    organizationType: '',
    llcTaxClassification: '',
    dba: '',
    dateOfIncorporation: '',
    publiclyTraded: '',
    companyAddress: '',
    businessPhone: '',
    businessFax: '',
    numberOfLocations: '',
    companyURL: '',
    merchantEmail: '',
    servicesProductsOffered: '',
    medicalChecklist: false,
    homeImprovementChecklist: false,
    powersportsChecklist: false,
    estimatedAnnualSales: '',
    estimatedAnnualFinanceVolume: '',
    averageCostOfProductService: '',
    declaredBankruptcy: '',
    bankruptcyWhen: '',
    principal1FirstName: '',
    principal1LastName: '',
    principal1DOB: '',
    principal1SSN: '',
    principal1Position: '',
    ownershipPercent: '',
    lengthOfOwnership: '',
    principal1HomeAddress: '',
    principalPersonalPhone: '',
    principal1Email: '',
    additionalOwners: '',
    principal2FirstName: '',
    principal2LastName: '',
    principal2DOB: '',
    principal2SSN: '',
    principal2Country: 'United States',
    ownershipPercent2: '',
    lengthOfOwnership2: '',
    principal2HomeAddress: '',
    principal2Position: '',
    principal2PersonalPhone: '',
    principal2Email: '',
    contactName: '',
    contactTitle: '',
    contactPhone: '',
    contactEmail: '',
    portalEmail: '',
    depositoryBankName: '',
    depositoryBankLocation: '',
    routingNumber: '',
    accountNumber: '',
    leadCaptureFormHost: '',
    crmUsed: '',
    automationsSetup: '',
  })

  const [agreements, setAgreements] = useState({
    merchantAgreements: false,
    creditAuthorization: false,
  })
  const [agreementDate, setAgreementDate] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const [signatureData, setSignatureData] = useState(null)
  const [signatureUrl, setSignatureUrl] = useState('')
  const [signatureS3Key, setSignatureS3Key] = useState('')
  const [uploadingSignature, setUploadingSignature] = useState(false)
  const [isDrawing, setIsDrawing] = useState(false)
  const canvasRef = useRef(null)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [toast, setToast] = useState(null)
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [sameAsPrincipal, setSameAsPrincipal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })

  useEffect(() => {
    setLoading(false)
  }, [])

  useEffect(() => {
    const handleMouseMove = (e) => {
      setMousePos({ x: e.clientX, y: e.clientY })
    }
    window.addEventListener('mousemove', handleMouseMove)
    return () => window.removeEventListener('mousemove', handleMouseMove)
  }, [])

  const scrollToFirstError = (errorKeys) => {
    if (errorKeys.length === 0) return
    const firstKey = errorKeys[0]
    requestAnimationFrame(() => {
      const el = document.getElementById(firstKey)
      if (el) {
        const y = el.getBoundingClientRect().top + window.pageYOffset - window.innerHeight / 3
        window.scrollTo({ top: y, behavior: 'smooth' })
        setTimeout(() => el.focus(), 400)
      }
    })
  }

  const handleChange = (e, overrideValue) => {
    const id = overrideValue !== undefined ? e : e.target.id
    const value = overrideValue !== undefined ? overrideValue : e.target.value
    setForm((prev) => ({ ...prev, [id]: value }))
    if (errors[id]) setErrors((prev) => ({ ...prev, [id]: '' }))
  }

  const handleRadioChange = (id, value) => {
    setForm((prev) => ({ ...prev, [id]: value }))
    if (errors[id]) setErrors((prev) => ({ ...prev, [id]: '' }))
  }

  const handlePhoneInput = (id, value) => {
    const digits = value.replace(/\D/g, '').substring(0, 10)
    let formatted = ''
    if (digits.length > 6) {
      formatted = `(${digits.substring(0, 3)}) ${digits.substring(3, 6)}-${digits.substring(6)}`
    } else if (digits.length > 3) {
      formatted = `(${digits.substring(0, 3)}) ${digits.substring(3)}`
    } else if (digits.length > 0) {
      formatted = `(${digits}`
    }
    setForm((prev) => ({ ...prev, [id]: formatted }))
    if (errors[id]) setErrors((prev) => ({ ...prev, [id]: '' }))
  }

  const handleCurrencyBlur = (id) => {
    const raw = form[id].replace(/[^0-9.]/g, '')
    if (!raw) return
    const num = parseFloat(raw)
    if (!isNaN(num)) {
      setForm((prev) => ({
        ...prev,
        [id]: `$ ${num.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`,
      }))
    }
  }

  const validateStep1 = () => {
    const newErrors = {}
    STEP1_REQUIRED.forEach((id) => {
      const val = form[id]
      if (!val || (typeof val === 'string' && !val.trim())) {
        newErrors[id] = 'This field is required.'
      }
    })
    if (form.companyName && form.companyName.trim().length < 2) newErrors.companyName = 'Business name must be at least 2 characters.'
    if (form.companyAddress && form.companyAddress.trim().length < 5) newErrors.companyAddress = 'Please enter a complete business address.'
    if (form.servicesProductsOffered && form.servicesProductsOffered.trim().length < 10) newErrors.servicesProductsOffered = 'Please provide at least 10 characters describing your services/products.'
    if (form.numberOfLocations && (isNaN(Number(form.numberOfLocations)) || Number(form.numberOfLocations) < 1)) newErrors.numberOfLocations = 'Number of locations must be at least 1.'
    if (form.federalTaxEIN && !/^\d{2}-\d{7}$/.test(form.federalTaxEIN)) newErrors.federalTaxEIN = 'Enter a valid EIN (XX-XXXXXXX).'
    if (form.businessPhone && !/^\(\d{3}\) \d{3}-\d{4}$/.test(form.businessPhone)) newErrors.businessPhone = 'Enter a valid phone number.'
    if (form.merchantEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.merchantEmail)) newErrors.merchantEmail = 'Enter a valid email address.'
    if (form.companyURL) {
      let url = form.companyURL
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url
      try { new URL(url) } catch { newErrors.companyURL = 'Enter a valid URL.' }
    }
    if (form.dateOfIncorporation) {
      const d = new Date(form.dateOfIncorporation)
      if (isNaN(d.getTime())) newErrors.dateOfIncorporation = 'Enter a valid date.'
    }
    if (form.declaredBankruptcy === 'Yes' && !form.bankruptcyWhen.trim()) {
      newErrors.bankruptcyWhen = 'Please provide details.'
    }
    const currencyFields = ['estimatedAnnualSales', 'estimatedAnnualFinanceVolume', 'averageCostOfProductService']
    currencyFields.forEach((id) => {
      if (form[id]) {
        const raw = form[id].replace(/[^0-9.]/g, '')
        const num = parseFloat(raw)
        if (raw && (isNaN(num) || num < 0)) newErrors[id] = 'Please enter a valid positive amount.'
      }
    })
    setErrors(newErrors)
    const errKeys = Object.keys(newErrors)
    if (errKeys.length > 0) scrollToFirstError(errKeys)
    return errKeys.length === 0
  }

  const validateStep2 = () => {
    const newErrors = {}
    STEP2_REQUIRED_P1.forEach((id) => {
      const val = form[id]
      if (!val || (typeof val === 'string' && !val.trim())) {
        newErrors[id] = 'This field is required.'
      }
    })
    if (form.principal1FirstName && form.principal1FirstName.trim().length < 2) newErrors.principal1FirstName = 'First name must be at least 2 characters.'
    if (form.principal1LastName && form.principal1LastName.trim().length < 2) newErrors.principal1LastName = 'Last name must be at least 2 characters.'
    if (form.principal1HomeAddress && form.principal1HomeAddress.trim().length < 5) newErrors.principal1HomeAddress = 'Please enter a complete home address.'
    if (form.principal1SSN && !/^\d{3}-\d{2}-\d{4}$/.test(form.principal1SSN)) newErrors.principal1SSN = 'Enter a valid SSN (XXX-XX-XXXX).'
    if (form.principalPersonalPhone && !/^\(\d{3}\) \d{3}-\d{4}$/.test(form.principalPersonalPhone)) newErrors.principalPersonalPhone = 'Enter a valid phone number.'
    if (form.principal1Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.principal1Email)) newErrors.principal1Email = 'Enter a valid email address.'
    if (form.principal1DOB) {
      const d = new Date(form.principal1DOB)
      if (isNaN(d.getTime())) newErrors.principal1DOB = 'Enter a valid date.'
    }
    const pct = parseFloat(form.ownershipPercent)
    if (form.ownershipPercent && (isNaN(pct) || pct <= 0 || pct > 100)) newErrors.ownershipPercent = 'Enter a percentage between 1% and 100%.'

    if (form.additionalOwners === 'Yes') {
      STEP2_REQUIRED_P2.forEach((id) => {
        const val = form[id]
        if (!val || (typeof val === 'string' && !val.trim())) {
          newErrors[id] = 'This field is required.'
        }
      })
      if (form.principal2FirstName && form.principal2FirstName.trim().length < 2) newErrors.principal2FirstName = 'First name must be at least 2 characters.'
      if (form.principal2LastName && form.principal2LastName.trim().length < 2) newErrors.principal2LastName = 'Last name must be at least 2 characters.'
      if (form.principal2HomeAddress && form.principal2HomeAddress.trim().length < 5) newErrors.principal2HomeAddress = 'Please enter a complete home address.'
      if (form.principal2SSN && !/^\d{3}-\d{2}-\d{4}$/.test(form.principal2SSN)) newErrors.principal2SSN = 'Enter a valid SSN (XXX-XX-XXXX).'
      if (form.principal2PersonalPhone && !/^\(\d{3}\) \d{3}-\d{4}$/.test(form.principal2PersonalPhone)) newErrors.principal2PersonalPhone = 'Enter a valid phone number.'
      if (form.principal2Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.principal2Email)) newErrors.principal2Email = 'Enter a valid email address.'
      if (form.principal2DOB) {
        const d = new Date(form.principal2DOB)
        if (isNaN(d.getTime())) newErrors.principal2DOB = 'Enter a valid date.'
      }
      const pct2 = parseFloat(form.ownershipPercent2)
      if (form.ownershipPercent2 && (isNaN(pct2) || pct2 <= 0 || pct2 > 100)) newErrors.ownershipPercent2 = 'Enter a percentage between 1% and 100%.'
      if (form.ownershipPercent && form.ownershipPercent2) {
        const total = parseFloat(form.ownershipPercent) + parseFloat(form.ownershipPercent2)
        if (total > 100) {
          newErrors.ownershipPercent2 = `Total ownership cannot exceed 100% (currently ${total}%).`
        }
      }
    }

    setErrors(newErrors)
    const errKeys = Object.keys(newErrors)
    if (errKeys.length > 0) scrollToFirstError(errKeys)
    return errKeys.length === 0
  }

  const validateStep3 = () => {
    const newErrors = {}
    STEP3_REQUIRED.forEach((id) => {
      const val = form[id]
      if (!val || (typeof val === 'string' && !val.trim())) {
        newErrors[id] = 'This field is required.'
      }
    })
    if (form.contactName && form.contactName.trim().length < 2) newErrors.contactName = 'Contact name must be at least 2 characters.'
    if (form.contactTitle && form.contactTitle.trim().length < 2) newErrors.contactTitle = 'Contact title must be at least 2 characters.'
    if (form.contactPhone && !/^\(\d{3}\) \d{3}-\d{4}$/.test(form.contactPhone)) newErrors.contactPhone = 'Enter a valid phone number.'
    if (form.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) newErrors.contactEmail = 'Enter a valid email address.'
    if (form.portalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.portalEmail)) newErrors.portalEmail = 'Enter a valid email address.'
    setErrors(newErrors)
    const errKeys = Object.keys(newErrors)
    if (errKeys.length > 0) scrollToFirstError(errKeys)
    return errKeys.length === 0
  }

  const validateStep4 = () => {
    const newErrors = {}
    STEP4_REQUIRED.forEach((id) => {
      const val = form[id]
      if (!val || (typeof val === 'string' && !val.trim())) {
        newErrors[id] = 'This field is required.'
      }
    })
    if (form.depositoryBankName && form.depositoryBankName.trim().length < 2) newErrors.depositoryBankName = 'Bank name must be at least 2 characters.'
    if (form.routingNumber && !/^\d{9}$/.test(form.routingNumber.replace(/\D/g, ''))) newErrors.routingNumber = 'Enter a valid 9-digit routing number.'
    if (form.accountNumber) {
      const acctDigits = form.accountNumber.replace(/\D/g, '')
      if (acctDigits.length < 4 || acctDigits.length > 17) newErrors.accountNumber = 'Account number must be between 4 and 17 digits.'
    }
    setErrors(newErrors)
    const errKeys = Object.keys(newErrors)
    if (errKeys.length > 0) scrollToFirstError(errKeys)
    return errKeys.length === 0
  }

  const validateStep5 = () => {
    const newErrors = {}
    if (!agreements.merchantAgreements) newErrors.merchantAgreements = 'You must agree to the Merchant Agreements.'
    if (!agreements.creditAuthorization) newErrors.creditAuthorization = 'You must acknowledge the Credit Authorization.'
    if (!agreementDate) newErrors.agreementDate = 'This field is required.'
    if (!signatureData && !signatureUrl) newErrors.signature = 'Please provide your signature.'
    if (uploadingSignature) newErrors.signature = 'Please wait for signature upload to complete.'
    if (!form.leadCaptureFormHost.trim()) newErrors.leadCaptureFormHost = 'This field is required.'
    else if (form.leadCaptureFormHost.trim().length < 2) newErrors.leadCaptureFormHost = 'Please provide a valid answer.'
    if (!form.crmUsed.trim()) newErrors.crmUsed = 'This field is required.'
    else if (form.crmUsed.trim().length < 2) newErrors.crmUsed = 'Please provide a valid answer.'
    if (!form.automationsSetup.trim()) newErrors.automationsSetup = 'This field is required.'
    else if (form.automationsSetup.trim().length < 2) newErrors.automationsSetup = 'Please provide a valid answer.'
    setErrors(newErrors)
    const errKeys = Object.keys(newErrors)
    if (errKeys.length > 0) scrollToFirstError(errKeys)
    return errKeys.length === 0
  }

  const handleNext1 = (e) => {
    e.preventDefault()
    if (!validateStep1()) return
    setStep(2)
  }

  const handleNext2 = (e) => {
    e.preventDefault()
    if (!validateStep2()) return
    setStep(3)
  }

  const handleNext3 = (e) => {
    e.preventDefault()
    if (!validateStep3()) return
    setStep(4)
  }

  const handleNext4 = (e) => {
    e.preventDefault()
    if (!validateStep4()) return
    setStep(5)
  }

  const handleBack = (e) => {
    e.preventDefault()
    setStep((prev) => Math.max(1, prev - 1))
    setErrors({})
  }

  const startDrawing = (e) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const x = ((e.clientX || e.touches[0].clientX) - rect.left) * scaleX
    const y = ((e.clientY || e.touches[0].clientY) - rect.top) * scaleY
    ctx.beginPath()
    ctx.moveTo(x, y)
    setIsDrawing(true)
  }

  const draw = (e) => {
    if (!isDrawing) return
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const x = ((e.clientX || e.touches[0].clientX) - rect.left) * scaleX
    const y = ((e.clientY || e.touches[0].clientY) - rect.top) * scaleY
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#fff'
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const uploadSignatureToS3 = async (dataUrl) => {
    try {
      setUploadingSignature(true)

      const blob = dataUrlToBlob(dataUrl)
      const file = new File([blob], `signature-${Date.now()}.png`, { type: 'image/png' })

      const fileKey = await uploadFileToS32(file, 'funding-signatures')
      const fileName = fileKey.split('/').pop()

      const isSafe = await waitForSafeScan(fileKey)

      if (!isSafe) {
        setToast({ type: 'error', message: 'Signature file blocked for security reasons.' })
        setSignatureData(null)
        return
      }

      let currentToken = salesforceToken
      if (!currentToken) {
        const tokenResult = await dispatch(fetchSalesforceToken())
        if (fetchSalesforceToken.fulfilled.match(tokenResult)) {
          currentToken = tokenResult.payload.access_token
        } else {
          setToast({ type: 'error', message: 'Authentication failed.' })
          return
        }
      }

      const response = await dispatch(fetchDocumentUploadUrl({
        fileName: fileName,
        contentType: file.type,
      })).unwrap()

      await uploadBinaryToS3(response.uploadUrl, file)

      setSignatureS3Key(response.s3Key)
      setSignatureUrl(`https://eazecap-uploads-2026.s3.amazonaws.com/${fileKey}`)
    } catch (error) {
      console.error('Signature upload failed:', error.message || error)
      setToast({ type: 'error', message: `Signature upload failed: ${error.message || 'Unknown error'}` })
    } finally {
      setUploadingSignature(false)
    }
  }

  const stopDrawing = () => {
    if (!isDrawing) return
    setIsDrawing(false)
    const canvas = canvasRef.current
    if (canvas) {
      const dataUrl = canvas.toDataURL()
      setSignatureData(dataUrl)
      uploadSignatureToS3(dataUrl)
    }
  }

  const clearSignature = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setSignatureData(null)
    setSignatureUrl('')
    setSignatureS3Key('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validateStep5()) return
    setSubmitting(true)

    try {
      const clean = (val) => (typeof val === 'string' ? val.replace(/^[\$,]\s*|,/g, '').trim() : val ?? '')
      const cleanNum = (val) => {
        const cleaned = clean(val)
        if (cleaned === '' || cleaned == null) return 0
        const num = parseFloat(cleaned)
        return isNaN(num) ? 0 : num
      }

      const payload = {
        firstName: clean(form.principal1FirstName),
        lastName: clean(form.principal1LastName),
        companyName: clean(form.companyName),
        companyURL: clean(form.companyURL),
        cellPhone: clean(form.businessPhone),
        email: clean(form.merchantEmail),
        companyAddress: clean(form.companyAddress),
        city: '',
        country: 'United States',
        state: '',
        zip: '',
        yearsInBusiness: 0,
        salesAgents: 0,
        referredBy: '',
        totalSales2024: 0,
        avgMonthlySales: 0,
        incorporatedState: '',
        accountId: form.accountId || '0015w00002PoGAnAAN',
        type: 'FundingIntake',
        magwitchMasterFormType: 'FundingIntake',
        federalTaxEIN: clean(form.federalTaxEIN),
        organizationType: clean(form.organizationType),
        llcTaxClassification: clean(form.llcTaxClassification),
        dba: clean(form.dba),
        dateOfIncorporation: clean(form.dateOfIncorporation),
        publiclyTraded: clean(form.publiclyTraded),
        businessPhone: clean(form.businessPhone),
        businessFax: clean(form.businessFax),
        numberOfLocations: cleanNum(form.numberOfLocations),
        merchantEmail: clean(form.merchantEmail),
        servicesProductsOffered: clean(form.servicesProductsOffered),
        medicalChecklist: form.medicalChecklist,
        homeImprovementChecklist: form.homeImprovementChecklist,
        powersportsChecklist: form.powersportsChecklist,
        estimatedAnnualSales: cleanNum(form.estimatedAnnualSales),
        estimatedAnnualFinanceVolume: cleanNum(form.estimatedAnnualFinanceVolume),
        averageCostOfProductService: cleanNum(form.averageCostOfProductService),
        declaredBankruptcy: clean(form.declaredBankruptcy),
        bankruptcyWhen: clean(form.bankruptcyWhen),
        principal1FirstName: clean(form.principal1FirstName),
        principal1LastName: clean(form.principal1LastName),
        principal1DOB: clean(form.principal1DOB),
        principal1SSN: clean(form.principal1SSN),
        principal1Position: clean(form.principal1Position),
        ownershipPercent: cleanNum(form.ownershipPercent),
        lengthOfOwnership: clean(form.lengthOfOwnership),
        principal1HomeAddress: clean(form.principal1HomeAddress),
        principalPersonalPhone: clean(form.principalPersonalPhone),
        principal1Email: clean(form.principal1Email),
        additionalOwners: clean(form.additionalOwners),
        principal2FirstName: clean(form.principal2FirstName),
        principal2LastName: clean(form.principal2LastName),
        principal2DOB: clean(form.principal2DOB),
        principal2SSN: clean(form.principal2SSN),
        principal2Country: clean(form.principal2Country),
        ownershipPercent2: cleanNum(form.ownershipPercent2),
        lengthOfOwnership2: clean(form.lengthOfOwnership2),
        principal2HomeAddress: clean(form.principal2HomeAddress),
        principal2Position: clean(form.principal2Position),
        principal2PersonalPhone: clean(form.principal2PersonalPhone),
        principal2Email: clean(form.principal2Email),
        contactName: clean(form.contactName),
        contactTitle: clean(form.contactTitle),
        contactPhone: clean(form.contactPhone),
        contactEmail: clean(form.contactEmail),
        portalEmail: clean(form.portalEmail),
        depositoryBankName: clean(form.depositoryBankName),
        depositoryBankLocation: clean(form.depositoryBankLocation),
        routingNumber: clean(form.routingNumber),
        accountNumber: clean(form.accountNumber),
        agreementDate,
        signatureData: signatureUrl || signatureData || '',
        signatureS3Key: signatureS3Key || '',
        merchantAgreements: agreements.merchantAgreements,
        creditAuthorization: agreements.creditAuthorization,
        leadCaptureFormHost: clean(form.leadCaptureFormHost),
        crmUsed: clean(form.crmUsed),
        automationsSetup: clean(form.automationsSetup),
      }
      console.log('Payload sent to API:', JSON.stringify(payload, null, 2))

      let submitted = false

      // Try primary API
      try {
        const tokenResult = await dispatch(fetchSalesforceToken())
        if (fetchSalesforceToken.fulfilled.match(tokenResult)) {
          const result = await dispatch(submitFundingData(payload))
          if (submitFundingData.fulfilled.match(result)) {
            submitted = true
          }
        }
      } catch (_) {
        // Primary failed, will try backup
      }

      // Fallback to backup API if primary failed
      if (!submitted) {
        console.log('Primary API failed, trying backup API...')
        const backupResult = await dispatch(submitToBackupApi(payload))
        if (!submitToBackupApi.fulfilled.match(backupResult)) {
          throw new Error(backupResult.payload || 'Submission failed on both APIs.')
        }
      }

      setShowSuccessModal(true)
      setForm({
        companyName: '', federalTaxEIN: '', organizationType: '', llcTaxClassification: '',
        dba: '', dateOfIncorporation: '', publiclyTraded: '', companyAddress: '',
        businessPhone: '', businessFax: '', numberOfLocations: '', companyURL: '',
        merchantEmail: '', servicesProductsOffered: '',
        medicalChecklist: false, homeImprovementChecklist: false, powersportsChecklist: false,
        estimatedAnnualSales: '', estimatedAnnualFinanceVolume: '',
        averageCostOfProductService: '', declaredBankruptcy: '', bankruptcyWhen: '',
        principal1FirstName: '', principal1LastName: '', principal1DOB: '', principal1SSN: '',
        principal1Position: '', ownershipPercent: '', lengthOfOwnership: '',
        principal1HomeAddress: '', principalPersonalPhone: '', principal1Email: '',
        additionalOwners: '',
        principal2FirstName: '', principal2LastName: '', principal2DOB: '', principal2SSN: '',
        principal2Country: 'United States', ownershipPercent2: '', lengthOfOwnership2: '',
        principal2HomeAddress: '', principal2Position: '', principal2PersonalPhone: '', principal2Email: '',
        contactName: '', contactTitle: '', contactPhone: '', contactEmail: '', portalEmail: '',
        depositoryBankName: '', depositoryBankLocation: '', routingNumber: '', accountNumber: '',
        leadCaptureFormHost: '', crmUsed: '', automationsSetup: '',
      })
      setAgreements({ merchantAgreements: false, creditAuthorization: false })
      setAgreementDate('')
      setSignatureData(null)
      setSignatureUrl('')
      setSignatureS3Key('')
      setStep(1)
    } catch (err) {
      setToast({ type: 'error', message: err.message })
    } finally {
      setSubmitting(false)
      setTimeout(() => setToast(null), 5000)
    }
  }

  const inputClass = (id) =>
    `ai-input ${errors[id] ? 'border-destructive ring-2 ring-destructive/20' : ''}`

  const renderField = (id, label, required, opts = {}) => (
    <div className="flex flex-col">
      <label htmlFor={id} className="ai-label">
        {label} {required && <span className="text-destructive ml-0.5">*</span>}
        {opts.optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </label>
      {opts.type === 'select' ? (
        <select id={id} value={form[id]} onChange={handleChange} className={`${inputClass(id)} appearance-none`}>
          <option value="">Select {label}</option>
          {opts.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : opts.type === 'textarea' ? (
        <textarea
          id={id}
          value={form[id]}
          onChange={handleChange}
          placeholder={opts.placeholder || ''}
          rows={opts.rows || 3}
          className={`${inputClass(id)} resize-none`}
        />
      ) : (
        <input
          type={opts.type || 'text'}
          id={id}
          value={form[id]}
          onChange={opts.phone ? (e) => handlePhoneInput(id, e.target.value) : opts.digits ? (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, opts.digits); setForm((p) => ({ ...p, [id]: v })); if (errors[id]) setErrors((p) => ({ ...p, [id]: '' })) } : handleChange}
          onBlur={opts.currency ? () => handleCurrencyBlur(id) : undefined}
          placeholder={opts.placeholder || ''}
          min={opts.min}
          max={opts.max}
          maxLength={opts.digits}
          className={inputClass(id)}
        />
      )}
      {errors[id] && (
        <span className="text-xs text-destructive mt-1">{errors[id]}</span>
      )}
    </div>
  )

  const toDate = (str) => {
    if (!str) return null
    const [y, m, d] = str.split('-')
    return new Date(+y, +m - 1, +d)
  }

  const formatDate = (date) => {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  const renderDatePicker = (id, label, required, dateValue, onChange, { maxDate } = {}) => (
    <div className="flex flex-col">
      <label htmlFor={id} className="ai-label">
        {label} {required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      <DatePicker
        id={id}
        selected={toDate(dateValue)}
        onChange={(date) => onChange(date ? formatDate(date) : '')}
        dateFormat="MM-dd-yyyy"
        placeholderText="MM-DD-YYYY"
        maxDate={maxDate}
        className={`ai-input ${errors[id] ? 'border-destructive' : ''}`}
        wrapperClassName="w-full"
        calendarClassName="ai-datepicker-calendar"
        showPopperArrow={false}
        popperPlacement="bottom-start"
        popperProps={{ middleware: [offset(4)] }}
      />
      {errors[id] && (
        <span className="text-xs text-destructive mt-1">{errors[id]}</span>
      )}
    </div>
  )

  const renderRadioGroup = (id, label, options, required) => (
    <div className="flex flex-col">
      <label className="ai-label">
        {label} {required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {options.map((opt) => (
          <label
            key={opt}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-all duration-200 ${
              form[id] === opt
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-card text-foreground hover:border-primary/50'
            }`}
          >
            <input
              type="radio"
              name={id}
              value={opt}
              checked={form[id] === opt}
              onChange={() => handleRadioChange(id, opt)}
              className="sr-only"
            />
            <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 transition-all ${
              form[id] === opt ? 'border-primary' : 'border-muted-foreground'
            }`}>
              {form[id] === opt && <span className="h-2 w-2 rounded-full bg-primary" />}
            </span>
            {opt}
          </label>
        ))}
      </div>
      {errors[id] && <span className="text-xs text-destructive mt-1">This field is required.</span>}
    </div>
  )

  const renderEINInput = () => (
    <div className="flex flex-col">
      <label htmlFor="federalTaxEIN" className="ai-label">
        Federal Tax ID / EIN <span className="text-destructive ml-0.5">*</span>
      </label>
      <div className="relative">
        <input
          type="text"
          id="federalTaxEIN"
          value={form.federalTaxEIN}
          onChange={(e) => {
            const raw = e.target.value.replace(/\D/g, '').substring(0, 9)
            let formatted = raw
            if (raw.length > 2) formatted = raw.substring(0, 2) + '-' + raw.substring(2)
            setForm((prev) => ({ ...prev, federalTaxEIN: formatted }))
            if (errors.federalTaxEIN) setErrors((prev) => ({ ...prev, federalTaxEIN: '' }))
          }}
          placeholder="XX-XXXXXXX"
          className={inputClass('federalTaxEIN')}
        />
      </div>
      {errors.federalTaxEIN && (
        <span className="text-xs text-destructive mt-1">{errors.federalTaxEIN}</span>
      )}
    </div>
  )

  const renderSSNInput = (prefix, label) => {
    const id = prefix + 'SSN'
    return (
      <div className="flex flex-col">
        <label htmlFor={id} className="ai-label">
          {label} <span className="text-destructive ml-0.5">*</span>
        </label>
        <div className="relative">
          <input
            type="text"
            id={id}
            value={form[id]}
            onChange={(e) => {
              const raw = e.target.value.replace(/\D/g, '').substring(0, 9)
              let formatted = raw
              if (raw.length > 3) formatted = raw.substring(0, 3) + '-' + raw.substring(3)
              if (raw.length > 5) formatted = raw.substring(0, 3) + '-' + raw.substring(3, 5) + '-' + raw.substring(5)
              setForm((prev) => ({ ...prev, [id]: formatted }))
              if (errors[id]) setErrors((prev) => ({ ...prev, [id]: '' }))
            }}
            placeholder="XXX-XX-XXXX"
            className={inputClass(id)}
          />
        </div>
        <p className="text-[11px] text-muted-foreground/80 mt-1">
          If this is not provided, Onboarding Cannot Proceed.
        </p>
        {errors[id] && (
          <span className="text-xs text-destructive mt-1">{errors[id]}</span>
        )}
      </div>
    )
  }

  const stepIndicator = () => (
    <div className="flex items-start justify-center gap-1.5 sm:gap-2 lg:gap-3 mb-6 sm:mb-8 overflow-x-auto pb-1">
      <div className={`flex flex-col items-center gap-0.5 sm:gap-1 shrink-0 ${step >= 1 ? 'text-primary' : 'text-muted-foreground'}`}>
        <span className={`grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full text-[11px] sm:text-sm font-bold border-2 transition-all ${
          step >= 1 ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
        }`}>1</span>
        <span className="text-[9px] sm:text-[10px] font-semibold leading-tight text-center whitespace-nowrap hidden sm:inline">Business</span>
      </div>
      <div className={`mt-[13px] sm:mt-4 h-px w-5 sm:w-8 lg:w-10 transition-all shrink-0 ${step >= 2 ? 'bg-primary' : 'bg-border'}`} />
      <div className={`flex flex-col items-center gap-0.5 sm:gap-1 shrink-0 ${step === 2 ? 'text-primary' : 'text-muted-foreground'}`}>
        <span className={`grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full text-[11px] sm:text-sm font-bold border-2 transition-all ${
          step >= 2 ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
        }`}>2</span>
        <span className="text-[9px] sm:text-[10px] font-semibold leading-tight text-center whitespace-nowrap hidden sm:inline">Principal</span>
      </div>
      <div className={`mt-[13px] sm:mt-4 h-px w-5 sm:w-8 lg:w-10 transition-all shrink-0 ${step >= 3 ? 'bg-primary' : 'bg-border'}`} />
      <div className={`flex flex-col items-center gap-0.5 sm:gap-1 shrink-0 ${step === 3 ? 'text-primary' : 'text-muted-foreground'}`}>
        <span className={`grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full text-[11px] sm:text-sm font-bold border-2 transition-all ${
          step >= 3 ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
        }`}>3</span>
        <span className="text-[9px] sm:text-[10px] font-semibold leading-tight text-center whitespace-nowrap hidden sm:inline">Contact</span>
      </div>
      <div className={`mt-[13px] sm:mt-4 h-px w-5 sm:w-8 lg:w-10 transition-all shrink-0 ${step >= 4 ? 'bg-primary' : 'bg-border'}`} />
      <div className={`flex flex-col items-center gap-0.5 sm:gap-1 shrink-0 ${step === 4 ? 'text-primary' : 'text-muted-foreground'}`}>
        <span className={`grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full text-[11px] sm:text-sm font-bold border-2 transition-all ${
          step >= 4 ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
        }`}>4</span>
        <span className="text-[9px] sm:text-[10px] font-semibold leading-tight text-center whitespace-nowrap hidden sm:inline">Banking</span>
      </div>
      <div className={`mt-[13px] sm:mt-4 h-px w-5 sm:w-8 lg:w-10 transition-all shrink-0 ${step >= 5 ? 'bg-primary' : 'bg-border'}`} />
      <div className={`flex flex-col items-center gap-0.5 sm:gap-1 shrink-0 ${step === 5 ? 'text-primary' : 'text-muted-foreground'}`}>
        <span className={`grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full text-[11px] sm:text-sm font-bold border-2 transition-all ${
          step === 5 ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
        }`}>5</span>
        <span className="text-[9px] sm:text-[10px] font-semibold leading-tight text-center whitespace-nowrap hidden sm:inline">Signing</span>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex flex-col bg-background ai-bg-grid relative overflow-hidden">
      <div
        className="pointer-events-none fixed h-[400px] w-[400px] rounded-full"
        style={{
          left: mousePos.x,
          top: mousePos.y,
          transform: 'translate(-50%, -50%)',
          background: 'radial-gradient(circle, rgba(59,130,246,0.07) 0%, rgba(0,0,0,0) 70%)',
          zIndex: 0,
        }}
      />
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <span className="loader"></span>
        </div>
      ) : (
      <>
      <header className="relative z-10 border-b border-border bg-card/80 backdrop-blur-md">
        <div className="mx-auto w-full max-w-[1300px] px-5 sm:px-8 flex h-16 items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span style={{ fontFamily: "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif", lineHeight: 'normal' }}>
              <span className="text-white text-[21px] font-medium">AI Funding </span>
              <span className="text-[21px] font-medium" style={{ color: 'rgb(96, 165, 250)' }}>Solutions</span>
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 py-16 sm:py-24">
        <div className="mx-auto w-full max-w-[1300px] px-5 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[45%_55%] lg:gap-16">
            <div className='z-10'>
              <span className="ai-eyebrow">
                <span className="ai-live-dot" aria-hidden="true"></span>
                {step === 1 ? 'Business Details' : step === 2 ? 'Principal Details' : step === 3 ? 'Contact Details' : step === 4 ? 'Banking Details' : 'Merchant Agreements'}
              </span>
              <h1 className="ai-heading mt-5 text-[26px] leading-[1.08] text-foreground sm:text-[34px] lg:text-[44px]">
                {step === 1 ? (
                  <>Tell us about your <span className="text-primary">business</span>.</>
                ) : step === 2 ? (
                  <>Principal <span className="text-primary">owner</span> information.</>
                ) : step === 3 ? (
                  <>Company <span className="text-primary">contact</span> for financing.</>
                ) : step === 4 ? (
                  <>Banking <span className="text-primary">information</span>.
                  </>
                ) : (
                  <>Merchant <span className="text-primary">agreements</span>.</>
                )}
              </h1>
              <p className="mt-5 text-[16px] leading-relaxed text-muted-foreground">
                {step === 1
                  ? 'Please provide your detailed business information below. All required fields must be completed before proceeding.'
                  : step === 2
                  ? 'Provide principal owner details to complete your application. This information must be filled correctly or enrollment cannot be processed.'
                  : step === 3
                  ? 'Provide company contact information for financing.'
                  : step === 4
                  ? 'Provide your banking details for funding disbursement.'
                  : 'Review and sign the merchant agreements to complete your application.'}
              </p>
              <p className="mt-8 text-[14px] text-muted-foreground">
                Questions? <a href="mailto:support@eazeconsulting.com" className="font-semibold text-primary no-underline">support@eazeconsulting.com</a>
              </p>
            </div>

            <div>
              {stepIndicator()}

              <div className="ai-card p-6 sm:p-8">
              <form onSubmit={step === 1 ? handleNext1 : step === 2 ? handleNext2 : step === 3 ? handleNext3 : step === 4 ? handleNext4 : handleSubmit} noValidate>

              {step === 1 && (
                <>
                  <div className="mb-7">
                    <h2 className="text-lg font-bold text-foreground">Business Information</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Please provide your detailed business information below.
                    </p>
                  </div>

                  <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-400">
                    <span className="font-semibold">Note:</span> All required fields must be completed before proceeding to the next step.
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    {renderField('companyName', 'Name of Business', true, { placeholder: 'Legal business name' })}
                    {renderEINInput()}
                  </div>

                  <div className="mt-5">
                    {renderRadioGroup('organizationType', 'Organization Type', ORG_TYPES, true)}
                  </div>

                  {form.organizationType === 'Limited Liability Company' && (
                    <div className="mt-5">
                      {renderField('llcTaxClassification', 'LLC Tax Classification', true, { type: 'select', options: LLC_TAX_CLASSIFICATIONS })}
                    </div>
                  )}

                  <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    {renderField('dba', 'DBA', false, { placeholder: 'Doing Business As', optional: true })}
                    {renderDatePicker('dateOfIncorporation', 'Date of Incorporation', true, form.dateOfIncorporation, (val) => handleChange('dateOfIncorporation', val))}
                  </div>

                  <div className="mt-5">
                    {renderRadioGroup('publiclyTraded', 'Publicly Traded?', ['Yes', 'No'], true)}
                  </div>

                  <div className="mt-6 border-t border-border pt-6">
                    <h3 className="text-sm font-bold text-foreground mb-4 uppercase tracking-wide">Business Address</h3>
                    <div className="space-y-5">
                      {renderField('companyAddress', 'Business Address', true, { placeholder: 'Street address, City, State, Zip' })}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    {renderField('businessPhone', 'Business Phone', true, { phone: true, placeholder: '(xxx) xxx-xxxx' })}
                    {renderField('businessFax', 'Business Fax', false, { phone: true, placeholder: '(xxx) xxx-xxxx', optional: true })}
                  </div>

                  <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    {renderField('numberOfLocations', 'Number of Locations', true, { type: 'number', placeholder: '1', min: 1 })}
                    {renderField('companyURL', 'Business Website', true, { type: 'url', placeholder: 'https://company.com' })}
                  </div>

                  <div className="mt-5">
                    {renderField('merchantEmail', 'Merchant Email', true, { type: 'email', placeholder: 'you@company.com' })}
                  </div>

                  <div className="mt-5">
                    {renderField('servicesProductsOffered', 'Services/Products Offered', true, { type: 'textarea', placeholder: 'Describe the services or products offered by your business', rows: 3 })}
                  </div>

                  <div className="mt-5">
                    <label className="ai-label mb-3 block">
                      Products / Services Checklists <span className="font-normal text-muted-foreground">(select all that apply)</span>
                    </label>
                    <div className="space-y-3">
                      <label className={`flex items-center gap-3 p-3 rounded-xl border-2 transition-all cursor-pointer ${
                        form.medicalChecklist ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50'
                      }`}>
                        <input
                          type="checkbox"
                          checked={form.medicalChecklist}
                          onChange={(e) => setForm((prev) => ({ ...prev, medicalChecklist: e.target.checked }))}
                          className="h-5 w-5 shrink-0 accent-primary"
                        />
                        <span className="text-sm text-foreground">Products/Services – Medical</span>
                      </label>
                      <label className={`flex items-center gap-3 p-3 rounded-xl border-2 transition-all cursor-pointer ${
                        form.homeImprovementChecklist ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50'
                      }`}>
                        <input
                          type="checkbox"
                          checked={form.homeImprovementChecklist}
                          onChange={(e) => setForm((prev) => ({ ...prev, homeImprovementChecklist: e.target.checked }))}
                          className="h-5 w-5 shrink-0 accent-primary"
                        />
                        <span className="text-sm text-foreground">Services/Products – Home Improvement</span>
                      </label>
                      <label className={`flex items-center gap-3 p-3 rounded-xl border-2 transition-all cursor-pointer ${
                        form.powersportsChecklist ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50'
                      }`}>
                        <input
                          type="checkbox"
                          checked={form.powersportsChecklist}
                          onChange={(e) => setForm((prev) => ({ ...prev, powersportsChecklist: e.target.checked }))}
                          className="h-5 w-5 shrink-0 accent-primary"
                        />
                        <span className="text-sm text-foreground">Product Types – Powersports</span>
                      </label>
                    </div>
                  </div>

                  <div className="mt-6 grid gap-5 sm:grid-cols-2">
                    {renderField('estimatedAnnualSales', 'Estimated Annual Sales', true, { currency: true, placeholder: '$ 0.00' })}
                    {renderField('estimatedAnnualFinanceVolume', 'Estimated Annual Finance Volume', true, { currency: true, placeholder: '$ 0.00' })}
                  </div>

                  <div className="mt-5">
                    {renderField('averageCostOfProductService', 'Average Cost of Product/Service', true, { currency: true, placeholder: '$ 0.00' })}
                  </div>

                  <div className="mt-6 border-t border-border pt-6">
                    {renderRadioGroup('declaredBankruptcy', 'Has the Company Ever Declared Bankruptcy?', ['Yes', 'No'], true)}
                    {form.declaredBankruptcy === 'Yes' && (
                      <div className="mt-4 sm:w-1/2">
                        {renderField('bankruptcyWhen', 'When?', true, { placeholder: 'Please provide details (date, case #, etc.)' })}
                      </div>
                    )}
                  </div>

                  <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <button type="submit" className="ai-btn-primary">
                      Next Step
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6"></path>
                      </svg>
                    </button>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                    <span className="font-semibold">Important:</span> This information must be filled correctly or enrollment cannot be processed.
                  </div>

                  <div className="mb-7">
                    <h2 className="text-lg font-bold text-foreground">PRINCIPAL INFORMATION</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Provide the primary owner/principal details for this business.
                    </p>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    {renderField('principal1FirstName', 'First Name', true, { placeholder: 'First Name' })}
                    {renderField('principal1LastName', 'Last Name', true, { placeholder: 'Last Name' })}
                  </div>

                  <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    {renderDatePicker('principal1DOB', 'Date of Birth', true, form.principal1DOB, (val) => handleChange('principal1DOB', val), { maxDate: new Date() })}
                    {renderSSNInput('principal1', 'Social Security Number (SSN)')}
                  </div>

                  <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    {renderField('principal1Position', 'Position', true, { type: 'select', options: PRINCIPAL_POSITIONS })}
                    {renderField('ownershipPercent', 'Ownership %', true, { type: 'number', placeholder: 'e.g. 23', min: 1, max: 100 })}
                  </div>

                  <div className="mt-5">
                    {renderField('lengthOfOwnership', 'Length of Ownership', true, { type: 'select', options: OWNERSHIP_MONTHS.map((m) => String(m) + (m === 1 ? ' month' : ' months')) })}
                  </div>

                  <div className="mt-6 border-t border-border pt-6">
                    <h3 className="text-sm font-bold text-foreground mb-4 uppercase tracking-wide">Home Address</h3>
                    <p className="text-xs text-muted-foreground mb-4">Must be the residential address of Principal 1.</p>
                    <div className="space-y-5">
                      {renderField('principal1HomeAddress', 'Home Address', true, { placeholder: 'Street address, City, State, Zip' })}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-5 sm:grid-cols-2">
                    {renderField('principalPersonalPhone', 'Personal Phone', true, { phone: true, placeholder: '(xxx) xxx-xxxx' })}
                    {renderField('principal1Email', 'E-mail', true, { type: 'email', placeholder: 'principal@email.com' })}
                  </div>

                  <div className="mt-6 border-t border-border pt-6">
                    {renderRadioGroup('additionalOwners', 'Additional Owner(s)?', ['Yes', 'No'], true)}

                    {form.additionalOwners === 'Yes' && (
                      <>
                        <div className="mt-6 border-t border-border pt-6">
                          <h3 className="text-base font-bold text-foreground mb-4">Principal 2 Information</h3>
                        </div>

                        <div className="grid gap-5 sm:grid-cols-2">
                          {renderField('principal2FirstName', 'First Name', true, { placeholder: 'First Name' })}
                          {renderField('principal2LastName', 'Last Name', true, { placeholder: 'Last Name' })}
                        </div>

                        <div className="mt-5 grid gap-5 sm:grid-cols-2">
                          {renderSSNInput('principal2', 'Social Security Number (SSN)')}
                          {renderDatePicker('principal2DOB', 'Date of Birth', true, form.principal2DOB, (val) => handleChange('principal2DOB', val), { maxDate: new Date() })}
                        </div>

                        <div className="mt-5 grid gap-5 sm:grid-cols-2">
                          {renderField('principal2Country', 'Country', true, { type: 'select', options: COUNTRIES })}
                          {renderField('ownershipPercent2', 'Ownership %', true, { type: 'number', placeholder: 'e.g. 23', min: 1, max: 100 })}
                        </div>

                        <div className="mt-5 grid gap-5 sm:grid-cols-2">
                          {renderField('lengthOfOwnership2', 'Length of Ownership', true, { type: 'select', options: OWNERSHIP_MONTHS.map((m) => String(m) + (m === 1 ? ' month' : ' months')) })}
                          {renderField('principal2Position', 'Position', true, { type: 'select', options: PRINCIPAL_POSITIONS })}
                        </div>

                        <div className="mt-6 border-t border-border pt-6">
                          <h3 className="text-sm font-bold text-foreground mb-4 uppercase tracking-wide">Home Address</h3>
                          <p className="text-xs text-muted-foreground mb-4">Must be the residential address of Principal 2.</p>
                          <div className="space-y-5">
                            {renderField('principal2HomeAddress', 'Home Address', true, { placeholder: 'Street address, City, State, Zip' })}
                          </div>
                        </div>

                        <div className="mt-5 grid gap-5 sm:grid-cols-2">
                          {renderField('principal2PersonalPhone', 'Phone', true, { phone: true, placeholder: '(xxx) xxx-xxxx' })}
                          {renderField('principal2Email', 'E-mail', true, { type: 'email', placeholder: 'email@address.com' })}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="ai-btn-secondary"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 12H5M11 18l-6-6 6-6"></path>
                      </svg>
                      Back
                    </button>
                    <button type="submit" className="ai-btn-primary">
                      Next Step
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6"></path>
                      </svg>
                    </button>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="mb-7">
                    <h2 className="text-lg font-bold text-foreground">COMPANY CONTACT FOR FINANCING</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Provide the contact person for this funding application.
                    </p>
                  </div>

                  <div className="mb-6 flex items-center gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
                    <input
                      type="checkbox"
                      id="sameAsPrincipal"
                      checked={sameAsPrincipal}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setSameAsPrincipal(checked)
                        if (checked) {
                          const firstName = form.principal1FirstName || ''
                          const lastName = form.principal1LastName || ''
                          setForm((prev) => ({
                            ...prev,
                            contactName: [firstName, lastName].filter(Boolean).join(' '),
                            contactTitle: prev.principal1Position || '',
                            contactPhone: prev.principalPersonalPhone || '',
                            contactEmail: prev.principal1Email || '',
                            portalEmail: prev.merchantEmail || '',
                          }))
                        } else {
                          setForm((prev) => ({
                            ...prev,
                            contactName: '',
                            contactTitle: '',
                            contactPhone: '',
                            contactEmail: '',
                            portalEmail: '',
                          }))
                        }
                        setErrors((prev) => {
                          const next = { ...prev }
                          delete next.contactName
                          delete next.contactTitle
                          delete next.contactPhone
                          delete next.contactEmail
                          return next
                        })
                      }}
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                    />
                    <label htmlFor="sameAsPrincipal" className="cursor-pointer select-none">
                      <span className="text-sm font-medium text-foreground">Same as Principal</span>
                      <span className="ml-2 text-xs text-muted-foreground">— Use Principal 1 details for this contact</span>
                    </label>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    {renderField('contactName', 'Contact Name', true, { placeholder: 'Full name' })}
                    {renderField('contactTitle', 'Contact Title', true, { placeholder: 'e.g. CEO, CFO' })}
                    {renderField('contactPhone', 'Contact Phone', true, { phone: true, placeholder: '(xxx) xxx-xxxx' })}
                    {renderField('contactEmail', 'Contact Email', true, { type: 'email', placeholder: 'contact@company.com' })}
                  </div>

                  <div className="mt-5">
                    {renderField('portalEmail', 'Portal Email', false, { type: 'email', placeholder: 'portal@company.com', optional: true })}
                    <p className="text-[11px] text-muted-foreground/80 mt-1">
                      Defaults to the Merchant Email from Step 1. Used for login credentials and Final Payout. CONTACT'S EMAIL ABOVE will be used if left blank.
                    </p>
                  </div>

                  <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="ai-btn-secondary"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 12H5M11 18l-6-6 6-6"></path>
                      </svg>
                      Back
                    </button>
                    <button type="submit" className="ai-btn-primary">
                      Next Step
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6"></path>
                      </svg>
                    </button>
                  </div>
                </>
              )}

              {step === 4 && (
                <>
                  <div className="mb-7">
                    <h2 className="text-lg font-bold text-foreground">BANKING INFORMATION</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Provide your banking details for funding disbursement.
                    </p>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    {renderField('depositoryBankName', 'Depository Bank Name', true, { placeholder: 'Bank name' })}
                    {renderField('depositoryBankLocation', 'Depository Bank Location', true, { placeholder: 'City, State' })}
                    {renderField('routingNumber', 'Routing / Transit Number', true, { placeholder: '9-digit routing number', digits: 9 })}
                    {renderField('accountNumber', 'Account Number', true, { placeholder: 'Account number' })}
                  </div>

                  <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="ai-btn-secondary"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 12H5M11 18l-6-6 6-6"></path>
                      </svg>
                      Back
                    </button>
                    <button type="submit" className="ai-btn-primary">
                      Next Step
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6"></path>
                      </svg>
                    </button>
                  </div>
                </>
              )}

              {step === 5 && (
                <>
                  <div className="mb-7">
                    <h2 className="text-lg font-bold text-foreground">SIGNATURE PAGE</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Review and sign the merchant agreements to complete your application.
                    </p>
                  </div>

                  <div className="space-y-3 sm:space-y-4">
                    <label className={`flex items-start gap-3 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${
                      errors.merchantAgreements
                        ? 'border-destructive bg-destructive/5'
                        : agreements.merchantAgreements
                          ? 'border-success bg-success/5'
                          : 'border-border bg-card hover:border-primary/50'
                    }`}>
                      <input
                        type="checkbox"
                        checked={agreements.merchantAgreements}
                        onChange={(e) => setAgreements((prev) => ({ ...prev, merchantAgreements: e.target.checked }))}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                      />
                      <span className="text-sm text-foreground">
                        Merchant Agreements ("I Agree") <span className="text-destructive">*</span>
                      </span>
                    </label>
                  </div>

                  <div className={`mt-6 rounded-xl border-2 p-4 sm:p-5 transition-all ${
                    errors.creditAuthorization
                      ? 'border-destructive bg-destructive/5'
                      : agreements.creditAuthorization
                        ? 'border-success bg-success/5'
                        : 'border-border bg-card'
                  }`}>
                    <h3 className="text-sm font-bold text-foreground mb-3 uppercase tracking-wide">Credit Authorization</h3>
                    <div className="text-xs sm:text-[13px] leading-relaxed text-muted-foreground space-y-3">
                      <p>
                        I authorize AI Funding Solutions and its affiliates to obtain consumer reports and/or investigate my creditworthiness,
                        employment, and other information about me. I understand that this authorization applies to any and all
                        transactions I may apply for and that AI Funding Solutions may share this information with its affiliates, partners,
                        and service providers for the purpose of processing this application and servicing any resulting funding.
                      </p>
                      <p>
                        I certify that all information provided in this application is true and complete to the best of my knowledge.
                        I understand that false statements may result in termination of the application and legal action.
                        I consent to the use of electronic signatures and records for this transaction.
                      </p>
                    </div>
                    <label className={`mt-4 flex items-start gap-3 p-3 rounded-xl border-2 transition-all cursor-pointer ${
                      errors.creditAuthorization
                        ? 'border-destructive/50 bg-destructive/5'
                        : agreements.creditAuthorization
                          ? 'border-success/50 bg-success/5'
                          : 'border-border bg-background hover:border-primary/50'
                    }`}>
                      <input
                        type="checkbox"
                        checked={agreements.creditAuthorization}
                        onChange={(e) => setAgreements((prev) => ({ ...prev, creditAuthorization: e.target.checked }))}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                      />
                      <span className="text-sm text-foreground">
                        I Acknowledge and Agree to the above Credit Authorization. <span className="text-destructive">*</span>
                      </span>
                    </label>
                  </div>

                  <div className="mt-6 flex flex-col">
                    {renderDatePicker('agreementDate', "Today's Date", true, agreementDate, setAgreementDate)}
                  </div>

                  <div className={`mt-6 rounded-xl border-2 p-4 sm:p-5 transition-all ${
                    errors.signature
                      ? 'border-destructive bg-destructive/5'
                      : signatureData
                        ? 'border-success bg-success/5'
                        : 'border-border bg-card'
                  }`}>
                    <h3 className="text-sm font-bold text-foreground mb-1 uppercase tracking-wide">Signature</h3>
                    <p className="text-xs text-muted-foreground mb-4">
                      By providing your signature below you acknowledge that you have read the Merchant Agreement and agree to be bound by its terms and conditions.
                    </p>
                    <div className="relative max-w-full">
                      <canvas
                        ref={canvasRef}
                        width={600}
                        height={180}
                        onMouseDown={startDrawing}
                        onMouseMove={draw}
                        onMouseUp={stopDrawing}
                        onMouseLeave={stopDrawing}
                        onTouchStart={startDrawing}
                        onTouchMove={draw}
                        onTouchEnd={stopDrawing}
                        className="w-full max-w-full h-[180px] rounded-xl bg-[#1a1a2e] border border-border cursor-crosshair touch-none"
                      />
                      {!signatureData && (
                        <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-xs text-muted-foreground/50 pointer-events-none select-none">
                          Sign above
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={clearSignature}
                      className="mt-3 text-xs text-muted-foreground underline hover:text-destructive transition-colors"
                    >
                      Clear Signature
                    </button>
                    {uploadingSignature && (
                      <p className="mt-2 text-xs text-primary animate-pulse">
                        Uploading signature to cloud...
                      </p>
                    )}
                    {signatureUrl && !uploadingSignature && (
                      <p className="mt-2 text-xs text-success">
                        Signature uploaded successfully.
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-muted-foreground/70">
                      This signature must match exactly the applicant name provided above.
                    </p>
                  </div>

                  <div className="mt-6 border-t border-border pt-6">
                    <div className="mb-5">
                      <h3 className="text-sm font-bold text-foreground mb-1 uppercase tracking-wide">Additional Information</h3>
                      <p className="text-xs text-muted-foreground">
                        Please answer the following questions to help us understand your current setup.
                      </p>
                    </div>

                    <div className="space-y-5">
                      {renderField('leadCaptureFormHost', 'Where is your lead capture form currently hosted?', true, { placeholder: 'e.g. GHL, Zoho, Salesforce, Monday CRM, etc.' })}
                      {renderField('crmUsed', 'What CRM do you use for storing your contacts?', true, { placeholder: 'e.g. GHL, Zoho, Salesforce, Monday CRM, etc.' })}
                      {renderField('automationsSetup', 'Where are your automations set up?', true, { placeholder: 'e.g. GHL, Zapier, Pabbly, Make, etc.' })}
                    </div>

                    <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-400">
                      <span className="font-semibold">GHL users only</span> – please add Gian as an Admin User in GHL now (<a href="mailto:gian@eazepay.com" className="underline">gian@eazepay.com</a>).
                    </div>
                  </div>

                  <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="ai-btn-secondary"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 12H5M11 18l-6-6 6-6"></path>
                      </svg>
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="ai-btn-primary w-full sm:w-auto"
                    >
                      {submitting && (
                        <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                      )}
                      {submitting ? 'Submitting...' : 'Submit'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6"></path>
                      </svg>
                    </button>
                  </div>

                  <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground/70 text-center sm:text-left">
                    By submitting, you agree to our{' '}
                    <a href="#" className="text-primary no-underline">Privacy Policy</a> and{' '}
                    <a href="#" className="text-primary no-underline">Terms of Service</a>.
                    We'll only use your details to contact you about your application.
                  </p>
                </>
              )}

              </form>
            </div>
          </div>
        </div>
      </div>
      </main>

      <footer className="relative z-10 border-t border-border bg-card">
        <div className="mx-auto w-full max-w-[1300px] px-5 sm:px-8 py-6">
          <div className="flex items-center justify-center">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground/50 uppercase">
              Powered by AI Funding Solutions
            </p>
          </div>
        </div>
      </footer>

      {toast && (
        <div
          className={`fixed top-6 right-6 z-[9999] px-5 py-3.5 rounded-xl text-sm font-semibold text-white transition-all duration-300 animate-slide-up ${
            toast.type === 'success' ? 'bg-success' : 'bg-destructive'
          }`}
        >
          {toast.type === 'success' && '✓ '}{toast.message}
        </div>
      )}

      {showSuccessModal && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto relative">
            <button
              onClick={() => setShowSuccessModal(false)}
              className="absolute top-3 right-3 z-10 grid h-10 w-10 place-items-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
            <div className="p-6 sm:p-8">
              <div className="flex justify-center mb-8">
                <Lottie
                  animationData={successAnimation}
                  loop={true}
                  speed={0.3}
                  style={{ width: 90, height: 90 }}
                />
              </div>
              <h2 className="text-xl font-bold text-foreground text-center">Application Submitted Successfully!</h2>
              <p className="mt-4 text-sm text-muted-foreground text-center">
                Thank you for your submission.
              </p>

              <div className="mt-6 rounded-xl bg-muted/20 border border-border p-5">
                <p className="text-sm font-semibold text-foreground text-center uppercase tracking-wide">
                  What's Next?
                </p>
                <p className="mt-1.5 text-[13px] text-muted-foreground text-center">
                  Please complete the following steps to finish your onboarding:
                </p>

                <div className="mt-4 space-y-3">
                  {[
                    {
                      step: '1',
                      text: 'Book your business entity call to complete your underwriting application.',
                      href: 'https://eazepay.io/entity-setup',
                    },
                    {
                      step: '2',
                      text: 'Book your Onboarding Success call with our team.',
                      href: 'https://eazepay.io/success-call',
                    },
                    {
                      step: '3',
                      text: 'Book your EZ Check Deployment call to integrate the pre-qualifying system into your CRM.',
                      href: 'https://eazepay.io/ez-check-deployment',
                    },
                  ].map(({ step, text, href }) => (
                    <div
                      key={step}
                      className="flex items-center gap-3 rounded-lg border border-border bg-muted/50 px-3.5 py-3"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                        {step}
                      </span>
                      <p className="flex-1 text-[13px] text-foreground leading-snug">{text}</p>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ai-btn-primary shrink-0 inline-flex items-center gap-1.5 text-[12px] px-3 py-2"
                        style={{ boxShadow: 'none' }}
                      >
                        Book Now
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                          <polyline points="15 3 21 3 21 9"></polyline>
                          <line x1="10" y1="14" x2="21" y2="3"></line>
                        </svg>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  )
}
