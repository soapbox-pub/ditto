import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { FormattedMessage, useIntl } from 'react-intl';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCurrentUserProfile } from '@/hooks/useCurrentUser';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { parseAuthorEvent } from '@/hooks/useAuthor';
import { useToast } from '@/hooks/useToast';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Loader2, Upload, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { NSchema as n } from '@nostrify/nostrify';
import type { NostrMetadata } from '@nostrify/nostrify';
import { useQueryClient } from '@tanstack/react-query';
import { useNostr } from '@nostrify/react';
import { UploadStatus } from '@/components/AttachmentProgress';
import { useUploadProfileImage } from '@/hooks/useUploadProfileImage';
import { completeProfileImetaTags } from '@/lib/computeProfileImeta';
import { fetchFreshEvent } from '@/lib/fetchFreshEvent';
import { publishedImageUrl } from '@/lib/metadataSchema';
import { parseNip05Address } from '@/lib/nip05';
import { carriedProfileTags } from '@/lib/profileImeta';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { z } from 'zod';
import { IntroImage } from '@/components/IntroImage';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { isValidAvatarShape } from '@/lib/avatarShape';
import { isAnimatedImage, METADATA_SCAN_BYTES } from '@/lib/imageMetadata';
import { isGifBytes } from '@/lib/runGifCrop';

// Extended form schema that includes custom fields and avatar shape
const formSchema = n.metadata().extend({
  // NIP-05 allows a bare domain (the root user `_@domain`), which the email check rejects.
  nip05: z.string().optional().refine((value) => !value?.trim() || parseNip05Address(value) !== undefined),
  fields: z.array(z.object({
    label: z.string(),
    value: z.string(),
  })).optional(),
  shape: z.string().optional(),
});

type ExtendedMetadata = z.infer<typeof formSchema>;

interface EditProfileFormProps {
  /** Called whenever form values change — used by the live preview */
  onValuesChange?: (values: Partial<NostrMetadata>) => void;
}

export const EditProfileForm: React.FC<EditProfileFormProps> = ({ onValuesChange }) => {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { nostr } = useNostr();
  const [showAdvanced, setShowAdvanced] = useState(false);

  const { user, metadata, event } = useCurrentUserProfile();
  const { mutateAsync: publishEvent, isPending } = useNostrPublish();
  const { prepare: prepareProfileImage, upload: uploadProfileImage, isPreparing, isPending: isUploading } = useUploadProfileImage();
  // imeta for every image uploaded this session, offered to the kind 0 on save.
  const uploadedImeta = useRef<string[][]>([]);
  const { toast } = useToast();

  // Crop dialog state
  const [cropState, setCropState] = useState<{
    open: boolean;
    imageSrc: string;
    aspect: number;
    field: 'picture' | 'banner';
    title: string;
  } | null>(null);

  // Parse existing fields from raw event content
  const parseFields = (): Array<{ label: string; value: string }> => {
    if (!event) return [];
    try {
      const parsed = JSON.parse(event.content);
      if (Array.isArray(parsed.fields)) {
        return parsed.fields
          .filter((f: unknown) => Array.isArray(f) && f.length >= 2)
          .map((f: string[]) => ({ label: f[0], value: f[1] }));
      }
    } catch {
      // Invalid JSON or no fields
    }
    return [];
  };

  // Parse existing shape from raw event content
  const parseShape = (): string => {
    if (!event) return '';
    try {
      const parsed = JSON.parse(event.content);
      if (isValidAvatarShape(parsed.shape)) return parsed.shape;
    } catch { /* ignore */ }
    return '';
  };

  // Initialize the form with default values
  const form = useForm<ExtendedMetadata>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      about: '',
      picture: '',
      banner: '',
      website: '',
      nip05: '',
      lud16: '',
      bot: false,
      fields: [],
      shape: '',
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { fields, append, remove } = useFieldArray({ control: form.control as any, name: 'fields' });

  // Update form values when user data is loaded
  useEffect(() => {
    if (metadata) {
      const existingFields = parseFields();
      form.reset({
        name: metadata.name || '',
        about: metadata.about || '',
        picture: publishedImageUrl(event?.content, 'picture') ?? '',
        banner: publishedImageUrl(event?.content, 'banner') ?? '',
        website: metadata.website || '',
        nip05: metadata.nip05 || '',
        lud16: metadata.lud16 || '',
        bot: metadata.bot || false,
        fields: existingFields,
        shape: parseShape(),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadata, event]);

  // Propagate live preview changes
  const notifyChange = useCallback(() => {
    if (!onValuesChange) return;
    const v = form.getValues();
    onValuesChange({
      name: v.name,
      display_name: v.display_name,
      about: v.about,
      picture: v.picture,
      banner: v.banner,
      website: v.website,
      nip05: v.nip05,
      lud16: v.lud16,
      bot: v.bot,
      shape: v.shape,
    } as Partial<NostrMetadata>);
  }, [form, onValuesChange]);

  // Watch all fields and propagate
  useEffect(() => {
    const sub = form.watch(() => notifyChange());
    return () => sub.unsubscribe();
  }, [form, notifyChange]);

  // Upload an image file and record its URL on the form.
  const uploadImage = async (file: File, field: 'picture' | 'banner') => {
    try {
      const { url, imeta } = await uploadProfileImage(file);
      uploadedImeta.current.unshift(imeta);
      form.setValue(field, url);
      notifyChange();
      toast({
        title: intl.formatMessage({ id: 'editProfile.toast.success', defaultMessage: "Success" }),
        description: field === 'picture' ? intl.formatMessage({ id: 'editProfile.toast.pictureUploaded', defaultMessage: "Profile picture uploaded successfully" }) : intl.formatMessage({ id: 'editProfile.toast.bannerUploaded', defaultMessage: "Banner uploaded successfully" }),
      });
    } catch (error) {
      console.error(`Failed to upload ${field}:`, error);
      toast({
        title: intl.formatMessage({ id: 'editProfile.toast.error', defaultMessage: "Error" }),
        description: field === 'picture' ? intl.formatMessage({ id: 'editProfile.toast.pictureUploadFailed', defaultMessage: "Failed to upload profile picture. Please try again." }) : intl.formatMessage({ id: 'editProfile.toast.bannerUploadFailed', defaultMessage: "Failed to upload banner. Please try again." }),
        variant: 'destructive',
      });
    }
  };

  // Open crop dialog when user picks a file
  const openCropDialog = async (picked: File, field: 'picture' | 'banner') => {
    const file = await prepareProfileImage(picked);
    if (!file) return;

    // GIFs are cropped frame by frame. Other animated images (APNG, animated
    // WebP) would be flattened by the crop canvas; upload them as-is.
    const head = new Uint8Array(await file.slice(0, METADATA_SCAN_BYTES).arrayBuffer());
    if (!isGifBytes(head) && isAnimatedImage(file.type, head)) {
      await uploadImage(file, field);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setCropState({
      open: true,
      imageSrc: objectUrl,
      aspect: field === 'picture' ? 1 : 3,
      field,
      title: field === 'picture' ? intl.formatMessage({ id: 'editProfile.cropPictureTitle', defaultMessage: "Crop Profile Picture" }) : intl.formatMessage({ id: 'editProfile.cropBannerTitle', defaultMessage: "Crop Banner Image" }),
    });
  };

  // Handle cropped blob — upload it
  const handleCropConfirm = async (blob: Blob) => {
    if (!cropState) return;
    const { field, imageSrc } = cropState;
    setCropState(null);
    URL.revokeObjectURL(imageSrc);

    const gif = blob.type === 'image/gif';
    const file = new File([blob], `${field}.${gif ? 'gif' : 'jpg'}`, { type: gif ? 'image/gif' : 'image/jpeg' });
    await uploadImage(file, field);
  };

  const handleCropCancel = () => {
    if (cropState) {
      URL.revokeObjectURL(cropState.imageSrc);
      setCropState(null);
    }
  };

  const onSubmit = async (values: ExtendedMetadata) => {
    if (!user) {
      toast({
        title: intl.formatMessage({ id: 'editProfile.toast.error', defaultMessage: "Error" }),
        description: intl.formatMessage({ id: 'editProfile.toast.notLoggedIn', defaultMessage: "You must be logged in to update your profile" }),
        variant: 'destructive',
      });
      return;
    }

    try {
      // Extract fields, shape, and other metadata
      const { fields: customFields, shape, ...standardMetadata } = values;

      // Read-modify-write against the freshest kind 0 (or the cached one, if
      // it's newer or the relays miss), so fields set elsewhere since this
      // form loaded survive the save.
      const fresh = await fetchFreshEvent(nostr, { kinds: [0], authors: [user.pubkey] });
      const prev = fresh && (!event || fresh.created_at >= event.created_at) ? fresh : event;
      let base: Record<string, unknown> = { ...metadata };
      try {
        const parsed: unknown = JSON.parse(prev?.content ?? '');
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          base = parsed as Record<string, unknown>;
        }
      } catch { /* corrupt or missing content — fall back to the cached metadata */ }

      // Combine existing metadata with new values. The form owns the custom
      // fields, so removing them all here removes them from the profile.
      const data: Record<string, unknown> = { ...base, ...standardMetadata };
      // As typed, not canonicalized: a bare `example.com` stays that, not `_@example.com`.
      const nip05 = standardMetadata.nip05?.trim().replace(/^@/, '') ?? '';
      data.nip05 = parseNip05Address(nip05) ? nip05 : '';
      delete data.fields;

      // Add shape only if set (an emoji string)
      if (shape && isValidAvatarShape(shape)) {
        data.shape = shape;
      } else {
        delete data.shape;
      }

      // Clean up empty values in standard metadata
      for (const key in data) {
        if (data[key] === '') {
          delete data[key];
        }
      }

      // Add custom fields if they exist (convert to array format)
      if (customFields && customFields.length > 0) {
        const nonEmptyFields = customFields.filter(f => f.label.trim() && f.value.trim());
        if (nonEmptyFields.length > 0) {
          data.fields = nonEmptyFields.map(f => [f.label, f.value]);
        }
      }

      // Publish the metadata event (kind 0)
      const published = await publishEvent({
        kind: 0,
        content: JSON.stringify(data),
        tags: [
          ...carriedProfileTags(prev?.tags ?? [], [...Object.keys(base), ...Object.keys(data)]),
          ...await completeProfileImetaTags(data, [...uploadedImeta.current, ...(prev?.tags ?? [])]),
        ],
        prev: prev ?? undefined,
      });

      // Optimistically seed the author cache from the freshly-signed event so
      // the profile name/avatar update immediately, before the relay confirms
      // and the queries below refetch.
      queryClient.setQueryData(['author', user.pubkey], parseAuthorEvent(published));

      // Invalidate queries to refresh the data
      queryClient.invalidateQueries({ queryKey: ['logins'] });
      queryClient.invalidateQueries({ queryKey: ['author', user.pubkey] });

      toast({
        title: intl.formatMessage({ id: 'editProfile.toast.success', defaultMessage: "Success" }),
        description: intl.formatMessage({ id: 'editProfile.toast.profileUpdated', defaultMessage: "Your profile has been updated" }),
      });
    } catch (error) {
      console.error('Failed to update profile:', error);
      toast({
        title: intl.formatMessage({ id: 'editProfile.toast.error', defaultMessage: "Error" }),
        description: intl.formatMessage({ id: 'editProfile.toast.updateFailed', defaultMessage: "Failed to update your profile. Please try again." }),
        variant: 'destructive',
      });
    }
  };

  return (
    <div>
      {/* Intro */}
      <div className="flex items-center gap-4 px-3 pt-2 pb-4">
        <IntroImage src="/profile-intro.png" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold"><FormattedMessage id="editProfile.identity.title" defaultMessage={"Your Identity"} /></h2>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            <FormattedMessage id="editProfile.identity.description" defaultMessage={"Customize your profile with a name, bio, images, and verification. This is how others will see you on Nostr."} />
          </p>
        </div>
      </div>

      {/* Crop dialog */}
      {cropState && (
        <ImageCropDialog
          open={cropState.open}
          imageSrc={cropState.imageSrc}
          aspect={cropState.aspect}
          title={cropState.title}
          onCancel={handleCropCancel}
          onCrop={handleCropConfirm}
        />
      )}

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 px-3">
          <div className="border-b border-border pb-5">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium"><FormattedMessage id="editProfile.name.label" defaultMessage={"Name"} /></FormLabel>
                  <FormControl>
                    <Input placeholder={intl.formatMessage({ id: 'editProfile.name.placeholder', defaultMessage: "Your name" })} {...field} className="h-9" />
                  </FormControl>
                  <FormDescription className="text-xs">
                    <FormattedMessage id="editProfile.name.description" defaultMessage={"This is your display name that will be displayed to others."} />
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="border-b border-border pb-5">
            <FormField
              control={form.control}
              name="about"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium"><FormattedMessage id="editProfile.about.label" defaultMessage={"Bio"} /></FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={intl.formatMessage({ id: 'editProfile.about.placeholder', defaultMessage: "Tell others about yourself" })}
                      className="resize-none min-h-20"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    <FormattedMessage id="editProfile.about.description" defaultMessage={"A short description about yourself."} />
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="border-b border-border pb-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="picture"
                render={({ field }) => (
                  <ImageUploadField
                    field={field}
                    label={intl.formatMessage({ id: 'editProfile.picture.label', defaultMessage: "Profile Picture" })}
                    placeholder="https://example.com/profile.jpg"
                    description={intl.formatMessage({ id: 'editProfile.picture.description', defaultMessage: "Upload an image or provide a URL" })}
                    previewType="square"
                    onPickFile={(file) => { void openCropDialog(file, 'picture'); }}
                  />
                )}
              />

              <FormField
                control={form.control}
                name="banner"
                render={({ field }) => (
                  <ImageUploadField
                    field={field}
                    label={intl.formatMessage({ id: 'editProfile.banner.label', defaultMessage: "Banner Image" })}
                    placeholder="https://example.com/banner.jpg"
                    description={intl.formatMessage({ id: 'editProfile.banner.description', defaultMessage: "Wide banner image for your profile" })}
                    previewType="wide"
                    onPickFile={(file) => { void openCropDialog(file, 'banner'); }}
                  />
                )}
              />
            </div>
          </div>

          <div className="border-b border-border pb-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="website"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium"><FormattedMessage id="editProfile.website.label" defaultMessage={"Website"} /></FormLabel>
                    <FormControl>
                      <Input placeholder="https://yourwebsite.com" {...field} className="h-9" />
                    </FormControl>
                    <FormDescription className="text-xs">
                      <FormattedMessage id="editProfile.website.description" defaultMessage={"Your personal website or social link"} />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nip05"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium"><FormattedMessage id="editProfile.nip05.label" defaultMessage={"NIP-05 Identifier"} /></FormLabel>
                    <FormControl>
                      <Input placeholder="you@example.com" {...field} className="h-9" />
                    </FormControl>
                    <FormDescription className="text-xs">
                      <FormattedMessage id="editProfile.nip05.description" defaultMessage={"Your verified Nostr identifier"} />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="lud16"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium"><FormattedMessage id="editProfile.lud16.label" defaultMessage={"Lightning Address"} /></FormLabel>
                    <FormControl>
                      <Input placeholder="you@walletofsatoshi.com" {...field} className="h-9" />
                    </FormControl>
                    <FormDescription className="text-xs">
                      <FormattedMessage id="editProfile.lud16.description" defaultMessage={"Your lightning address for receiving zaps"} />
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Custom Profile Fields */}
          <div className="border-b border-border pb-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <FormLabel className="text-xs font-medium"><FormattedMessage id="editProfile.fields.label" defaultMessage={"Profile Fields"} /></FormLabel>
                  <FormDescription className="text-xs mt-1">
                    <FormattedMessage id="editProfile.fields.description" defaultMessage={"Add custom fields like social links, Bitcoin address, or other info"} />
                  </FormDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append({ label: '', value: '' })}
                  className="h-8 text-xs"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  <FormattedMessage id="editProfile.fields.addField" defaultMessage={"Add Field"} />
                </Button>
              </div>

              {fields.length > 0 && (
                <div className="space-y-3 pt-2">
                  {fields.map((field, index) => (
                    <div key={field.id} className="grid grid-cols-[1fr,2fr,auto] gap-2 items-start">
                      <FormField
                        control={form.control}
                        name={`fields.${index}.label`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                placeholder={intl.formatMessage({ id: 'editProfile.fields.labelPlaceholder', defaultMessage: "Label" })}
                                {...field}
                                className="h-9"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name={`fields.${index}.value`}
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                placeholder={intl.formatMessage({ id: 'editProfile.fields.valuePlaceholder', defaultMessage: "Value or URL" })}
                                {...field}
                                className="h-9"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => remove(index)}
                        className="h-9 w-9 text-destructive can-hover:text-destructive"
                        title={intl.formatMessage({ id: 'editProfile.fields.removeField', defaultMessage: "Remove field" })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Advanced Settings */}
          <div className="border-b border-border pb-5">
            <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-between p-0 h-auto can-hover:bg-transparent"
                >
                  <span className="text-xs font-medium text-muted-foreground"><FormattedMessage id="editProfile.advanced" defaultMessage={"Advanced Settings"} /></span>
                  {showAdvanced ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-4">
                <FormField
                  control={form.control}
                  name="bot"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border border-border-subtle p-3">
                      <div className="space-y-0.5">
                        <FormLabel className="text-sm"><FormattedMessage id="editProfile.bot.label" defaultMessage={"Bot Account"} /></FormLabel>
                        <FormDescription className="text-xs">
                          <FormattedMessage id="editProfile.bot.description" defaultMessage={"Mark this account as automated or a bot"} />
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          className="scale-90"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </CollapsibleContent>
            </Collapsible>
          </div>

          <div className="pt-2 pb-4 space-y-3">
            {isUploading && <UploadStatus preparing={isPreparing} />}
            <Button
              type="submit"
              className="w-full md:w-auto"
              disabled={isPending || isUploading}
            >
              {(isPending || isUploading) && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              <FormattedMessage id="editProfile.save" defaultMessage={"Save Profile"} />
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
};

// Reusable component for image upload fields
interface ImageUploadFieldProps {
  field: {
    value: string | undefined;
    onChange: (value: string) => void;
    name: string;
    onBlur: () => void;
  };
  label: string;
  placeholder: string;
  description: string;
  previewType: 'square' | 'wide';
  onPickFile: (file: File) => void;
}

const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  field,
  label,
  placeholder,
  description,
  previewType,
  onPickFile,
}) => {
  const intl = useIntl();
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <FormItem>
      <FormLabel className="text-xs font-medium">{label}</FormLabel>
      <div className="flex flex-col gap-2">
        <FormControl>
          <Input
            placeholder={placeholder}
            name={field.name}
            value={field.value ?? ''}
            onChange={e => field.onChange(e.target.value)}
            onBlur={field.onBlur}
            className="h-9"
          />
        </FormControl>
        <div className="flex items-center gap-2">
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onPickFile(file);
                // Reset input so re-selecting same file triggers onChange
                e.target.value = '';
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 text-xs"
          >
            <Upload className="h-3 w-3 mr-1.5" />
            <FormattedMessage id="editProfile.uploadCrop" defaultMessage={"Upload & Crop"} />
          </Button>
          {field.value && (
            <div className={`h-8 ${previewType === 'square' ? 'w-8' : 'w-20'} rounded overflow-hidden border`}>
              <img
                src={field.value}
                alt={intl.formatMessage({ id: 'editProfile.previewAlt', defaultMessage: "{label} preview" }, { label })}
                className="h-full w-full object-cover"
                decoding="async"
              />
            </div>
          )}
        </div>
      </div>
      <FormDescription className="text-xs">
        {description}
      </FormDescription>
      <FormMessage />
    </FormItem>
  );
};
